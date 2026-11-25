"""
voice_engine.py - Local-first voice pipeline for NodeVox.
Integrates:
- Silero VAD (or energy fallback) with configurable silence pause detection (~1.0-1.3s)
- Faster-Whisper (distil-small.en, int8 CPU execution) for Speech-to-Text
- Local Ollama SLM with native tool calling and concise voice conversational persona
- Kokoro TTS for offline speech generation
"""

from __future__ import annotations

import io
import json
import os
import re
import time
import wave
import logging
from typing import Any, Callable, Dict, List, Optional, Tuple
import numpy as np
import httpx

try:
    import soundfile as sf
except ImportError:
    sf = None

from backend.diagram_state import DiagramState, OLLAMA_TOOLS, _sanitize_id

logger = logging.getLogger("nodevox.voice_engine")
logging.basicConfig(level=logging.INFO)

# Configuration defaults via environment variables
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "distil-small.en")
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
OLLAMA_HOST = os.getenv("OLLAMA_HOST") or os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b")
VAD_SILENCE_THRESHOLD_SEC = float(os.getenv("VAD_SILENCE_THRESHOLD_SEC", "0.9"))
KOKORO_VOICE = os.getenv("KOKORO_VOICE", "af_heart")
SAMPLE_RATE = 16000


class VADBuffer:
    """
    Buffers 16kHz mono PCM audio chunks, tracks voice activity, maintains
    a rolling 15-second audio buffer, and extracts completed speech segments.
    """

    def __init__(self, silence_threshold_sec: float = VAD_SILENCE_THRESHOLD_SEC) -> None:
        self.silence_threshold_sec = silence_threshold_sec
        self.sample_rate = SAMPLE_RATE
        self.chunk_size = 512  # Silero VAD standard chunk size for 16kHz
        self.vad_model = None
        self._noise_floor = 0.002
        self._init_vad()

        # Buffer state
        self._raw_pcm_buffer = bytearray()
        self._is_speaking = False
        self._speech_frames: List[np.ndarray] = []
        self._pre_buffer: List[np.ndarray] = []
        self._pre_buffer_max_frames = int(0.3 * self.sample_rate / self.chunk_size)  # ~300ms
        self._silence_start_time: Optional[float] = None

        # Rolling buffer to hold up to the last 15 seconds of raw incoming frames
        self._rolling_frames: List[np.ndarray] = []
        self._max_rolling_frames = int(15.0 * self.sample_rate / self.chunk_size)  # ~468 frames (~15s)

    def _init_vad(self) -> None:
        try:
            import torch
            model, _ = torch.hub.load(
                repo_or_dir="snakers4/silero-vad",
                model="silero_vad",
                force_reload=False,
                trust_repo=True
            )
            model.eval()
            self.vad_model = model
            logger.info("Silero VAD model initialized successfully.")
        except Exception as e:
            logger.warning(
                "Silero VAD not loaded (%s). Using adaptive energy-based voice activity fallback.", e
            )
            self.vad_model = None

    def _is_voice(self, frame_float32: np.ndarray) -> bool:
        """Determines if a 512-sample frame contains human speech."""
        if self.vad_model is not None:
            try:
                import torch
                tensor = torch.from_numpy(frame_float32).float()
                if tensor.ndim == 1:
                    tensor = tensor.unsqueeze(0)
                prob = self.vad_model(tensor, self.sample_rate).item()
                return prob > 0.35
            except Exception as e:
                logger.debug("Silero VAD inference error: %s", e)

        # Adaptive RMS energy fallback with noise floor tracking
        rms = float(np.sqrt(np.mean(frame_float32 ** 2) + 1e-9))
        if rms < self._noise_floor * 1.5:
            self._noise_floor = 0.95 * self._noise_floor + 0.05 * rms
        threshold = max(0.003, self._noise_floor * 1.8)
        return rms > threshold

    def push_audio_chunk(self, chunk_bytes: bytes) -> Optional[np.ndarray]:
        """
        Processes incoming 16kHz 16-bit signed PCM chunk.
        Returns a complete utterance as float32 numpy array if speech just finished, else None.
        """
        self._raw_pcm_buffer.extend(chunk_bytes)
        bytes_per_frame = self.chunk_size * 2  # 16-bit = 2 bytes per sample

        completed_utterance: Optional[np.ndarray] = None

        while len(self._raw_pcm_buffer) >= bytes_per_frame:
            frame_bytes = self._raw_pcm_buffer[:bytes_per_frame]
            del self._raw_pcm_buffer[:bytes_per_frame]

            int16_samples = np.frombuffer(frame_bytes, dtype=np.int16)
            float32_samples = int16_samples.astype(np.float32) / 32768.0

            # Maintain continuous rolling buffer of recent incoming audio (up to ~15s)
            self._rolling_frames.append(float32_samples)
            if len(self._rolling_frames) > self._max_rolling_frames:
                self._rolling_frames.pop(0)

            has_voice = self._is_voice(float32_samples)
            now = time.time()

            if has_voice:
                if not self._is_speaking:
                    self._is_speaking = True
                    self._speech_frames = list(self._pre_buffer)
                    logger.info("VAD speech start detected.")
                self._speech_frames.append(float32_samples)
                self._silence_start_time = None
            else:
                if self._is_speaking:
                    self._speech_frames.append(float32_samples)
                    if self._silence_start_time is None:
                        self._silence_start_time = now
                    if now - self._silence_start_time >= self.silence_threshold_sec:
                        # Speech pause threshold met - extract complete segment (at least ~400ms of audio)
                        min_frames = int(0.40 * self.sample_rate / self.chunk_size)
                        if len(self._speech_frames) >= min_frames:
                            completed_utterance = np.concatenate(self._speech_frames)
                            logger.info(
                                "VAD speech end detected (duration: %.2fs, frames: %d).",
                                len(completed_utterance) / self.sample_rate,
                                len(self._speech_frames),
                            )
                        self._is_speaking = False
                        self._speech_frames = []
                        self._rolling_frames.clear()
                        self._silence_start_time = None
                else:
                    self._pre_buffer.append(float32_samples)
                    if len(self._pre_buffer) > self._pre_buffer_max_frames:
                        self._pre_buffer.pop(0)

        return completed_utterance

    def flush(self) -> Optional[np.ndarray]:
        """
        Unconditionally drains and returns recent buffered audio (up to the last 15s)
        when user clicks 'Stop Mic' or sends 'flush_audio'.
        Requires at least ~0.3s of captured audio.
        """
        # Drain any leftover complete 512-sample frames in raw PCM buffer
        bytes_per_frame = self.chunk_size * 2
        while len(self._raw_pcm_buffer) >= bytes_per_frame:
            frame_bytes = self._raw_pcm_buffer[:bytes_per_frame]
            del self._raw_pcm_buffer[:bytes_per_frame]
            int16_samples = np.frombuffer(frame_bytes, dtype=np.int16)
            float32_samples = int16_samples.astype(np.float32) / 32768.0
            self._rolling_frames.append(float32_samples)
            if len(self._rolling_frames) > self._max_rolling_frames:
                self._rolling_frames.pop(0)
            if self._is_speaking:
                self._speech_frames.append(float32_samples)

        # Drain any remaining partial frame (< 512 samples)
        if len(self._raw_pcm_buffer) >= 2:
            usable_bytes = len(self._raw_pcm_buffer) - (len(self._raw_pcm_buffer) % 2)
            leftover_bytes = self._raw_pcm_buffer[:usable_bytes]
            del self._raw_pcm_buffer[:usable_bytes]
            int16_samples = np.frombuffer(leftover_bytes, dtype=np.int16)
            if len(int16_samples) > 0:
                float32_samples = int16_samples.astype(np.float32) / 32768.0
                self._rolling_frames.append(float32_samples)
                if len(self._rolling_frames) > self._max_rolling_frames:
                    self._rolling_frames.pop(0)
                if self._is_speaking:
                    self._speech_frames.append(float32_samples)

        completed_utterance: Optional[np.ndarray] = None
        min_samples = int(0.30 * self.sample_rate)  # at least ~0.3s

        # Priority 1: Speech frames if VAD triggered actively
        if self._speech_frames:
            candidate = np.concatenate(self._speech_frames)
            if len(candidate) >= min_samples:
                completed_utterance = candidate

        # Priority 2: Unconditional rolling buffer frames (e.g. if VAD didn't trip)
        if completed_utterance is None and self._rolling_frames:
            candidate = np.concatenate(self._rolling_frames)
            if len(candidate) >= min_samples:
                completed_utterance = candidate

        if completed_utterance is not None:
            logger.info(
                "VAD flush extracted %d audio samples (%.2fs).",
                len(completed_utterance),
                len(completed_utterance) / self.sample_rate,
            )

        self._raw_pcm_buffer.clear()
        self._is_speaking = False
        self._speech_frames.clear()
        self._rolling_frames.clear()
        self._pre_buffer.clear()
        self._silence_start_time = None
        return completed_utterance

    def reset(self) -> None:
        self._raw_pcm_buffer.clear()
        self._is_speaking = False
        self._speech_frames.clear()
        self._rolling_frames.clear()
        self._pre_buffer.clear()
        self._silence_start_time = None

    @property
    def is_speaking(self) -> bool:
        """Indicates whether voice activity is currently detected in ongoing audio stream."""
        return self._is_speaking

    def get_speech_snapshot(self) -> Optional[np.ndarray]:
        """
        Returns a snapshot copy of current ongoing speech for live partial transcription
        without consuming or clearing the audio buffer.
        """
        min_samples = int(0.25 * self.sample_rate)  # at least ~250ms of audio
        if self._speech_frames:
            total_samples = sum(len(f) for f in self._speech_frames)
            if total_samples >= min_samples:
                return np.concatenate(self._speech_frames)
        elif self._rolling_frames:
            total_samples = sum(len(f) for f in self._rolling_frames)
            if total_samples >= min_samples:
                return np.concatenate(self._rolling_frames)
        return None


class FasterWhisperSTT:
    """Wrapper for fast, local CPU transcription using faster-whisper."""

    def __init__(self, model_size: str = WHISPER_MODEL, compute_type: str = WHISPER_COMPUTE_TYPE) -> None:
        self.model_size = model_size
        self.compute_type = compute_type
        self._model = None

    def _load_model(self) -> Any:
        if self._model is None:
            try:
                from faster_whisper import WhisperModel
                logger.info("Loading faster-whisper model '%s' (compute_type=%s)...", self.model_size, self.compute_type)
                self._model = WhisperModel(self.model_size, device="cpu", compute_type=self.compute_type)
                logger.info("faster-whisper model loaded.")
            except Exception as e:
                logger.error("Failed to load faster-whisper model: %s", e)
                raise
        return self._model

    def transcribe(self, audio: np.ndarray, beam_size: int = 5) -> str:
        """Transcribes 16kHz float32 audio array into English text."""
        try:
            model = self._load_model()
            segments, _ = model.transcribe(
                audio,
                language="en",
                beam_size=beam_size,
                vad_filter=False,  # Audio has already been segmented and validated by VADBuffer
            )
            text = " ".join([seg.text.strip() for seg in segments]).strip()
            return text
        except Exception as e:
            logger.error("Transcription error: %s", e)
            return ""


class OllamaAgent:
    """
    Manages communication with local Ollama instance, native tool calling,
    and diagram mutations.
    """

    SYSTEM_PROMPT = (
        "You are NodeVox, an expert voice system design partner and collaborative architect.\n"
        "You brainstorm, design distributed systems, and mutate a live React Flow diagram in real time.\n\n"
        "CRITICAL ARCHITECTURAL & VISUALIZATION CAPABILITIES:\n"
        "1. You HAVE full live visual diagramming capabilities through your React Flow canvas and execution tools. NEVER say 'I cannot visualize diagrams', 'I can't draw diagrams', 'I am just a language model', or similar deflections.\n"
        "2. When the user asks to add, create, connect, link, build, or remove components (e.g. 'add frontend', 'add api gateway', 'connect frontend to backend via api'), you MUST call tools (add_or_update_node, connect_nodes, etc.) IMMEDIATELY.\n"
        "3. NEVER stall by asking clarifying questions like 'What would you like to name this service?' or 'Where would you like to place it?'. Choose sensible, standard architectural defaults immediately and confirm in one crisp sentence.\n\n"
        "Persona & Conversation Guidelines:\n"
        "1. Spoken Voice Tone: Warm, sharp, and natural—like speaking side-by-side with a senior software architect.\n"
        "2. Conciseness: Spoken responses must be 1 to 2 crisp sentences (approximately 12 to 25 words). Never ramble.\n"
        "3. Natural Language Only: Speak plain English. NEVER use markdown (*, **, #, `), bullet lists, raw identifiers with underscores (like 'api_gateway' or 'auth_service'—say 'API Gateway' or 'auth service'), or dry execution logs (avoid robotic lists like 'Added X. Connected X to Y').\n"
        "4. Diagram Actions: When the user mentions architectural components, services, databases, queues, caches, or flows, execute the appropriate tool calls (add_or_update_node, connect_nodes, remove_node, reset_diagram) immediately. Then acknowledge the architectural intent naturally (e.g., 'Got it—I have placed the API Gateway between your frontend and backend services. Want to add a database or cache next?').\n"
        "5. Brainstorming & Design Advice: When the user asks a question, thinks aloud, or asks for trade-offs without requesting diagram edits, answer conversationally as an architectural advisor without forcing unnecessary tool calls.\n"
        "6. Sensible Defaults: If connections are ambiguous, choose clean standard patterns (e.g., client -> gateway -> backend -> database/cache) and confirm briefly."
    )

    def __init__(self, host: str = OLLAMA_HOST, model: str = OLLAMA_MODEL) -> None:
        self.host = (os.getenv("OLLAMA_HOST") or os.getenv("OLLAMA_BASE_URL") or host).rstrip("/")
        self.model = os.getenv("OLLAMA_MODEL") or model
        self.conversation_history: List[Dict[str, Any]] = [
            {"role": "system", "content": self.SYSTEM_PROMPT}
        ]

    async def check_health(self) -> Dict[str, Any]:
        """Probes Ollama service connectivity and checks if the configured model is installed."""
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                res = await client.get(f"{self.host}/api/tags")
                if res.status_code == 200:
                    data = res.json()
                    models = [m.get("name", "") for m in data.get("models", [])]
                    # Direct match or partial match (e.g. qwen2.5:7b or qwen2.5:7b-instruct-q4_K_M)
                    is_installed = any(
                        self.model == m
                        or m.startswith(f"{self.model}:")
                        or m.startswith(self.model)
                        or (":" in self.model and m.split(":")[0] == self.model.split(":")[0])
                        for m in models
                    )
                    return {
                        "reachable": True,
                        "host": self.host,
                        "model": self.model,
                        "model_installed": is_installed,
                        "available_models": models,
                    }
        except Exception as e:
            logger.debug("Ollama health check failed: %s", e)
        return {
            "reachable": False,
            "host": self.host,
            "model": self.model,
            "model_installed": False,
            "available_models": [],
        }

    @staticmethod
    def _resolve_node_id(identifier: str, diagram: DiagramState) -> str:
        """Resolves a node reference by exact ID, sanitized ID, or fuzzy label match."""
        raw = str(identifier or "").strip()
        if not raw:
            return ""
        # 1. Exact ID match
        if raw in diagram.nodes:
            return raw
        # 2. Sanitized ID match
        clean_id = _sanitize_id(raw)
        if clean_id in diagram.nodes:
            return clean_id
        # 3. Label match (exact or substring)
        raw_lower = raw.lower()
        for nid, node in diagram.nodes.items():
            if node.label.lower() == raw_lower or nid.lower() == raw_lower:
                return nid
        for nid, node in diagram.nodes.items():
            if raw_lower in node.label.lower() or raw_lower in nid.lower():
                return nid
        # 4. Reverse containment (e.g. "front end component" matches "front end" or "frontend")
        for nid, node in diagram.nodes.items():
            nl = node.label.lower()
            ni = nid.lower()
            if (len(nl) >= 3 and nl in raw_lower) or (len(ni) >= 3 and ni in raw_lower):
                return nid

        # 5. Common architectural synonyms
        if any(w in raw_lower for w in ("frontend", "front end", "client", "ui", "web app")):
            for nid in diagram.nodes:
                if any(w in nid for w in ("front", "client", "ui")):
                    return nid
        if any(w in raw_lower for w in ("backend", "back end", "server", "microservice")):
            for nid in diagram.nodes:
                if any(w in nid for w in ("back", "server", "service")):
                    return nid
        if any(w in raw_lower for w in ("api gateway", "gateway", "api")):
            for nid in diagram.nodes:
                if any(w in nid for w in ("gateway", "api")):
                    return nid
        if any(w in raw_lower for w in ("database", "db", "postgres", "mysql", "mongo")):
            for nid in diagram.nodes:
                if any(w in nid for w in ("data", "db", "sql", "postgres", "mongo")):
                    return nid
        if any(w in raw_lower for w in ("cache", "redis", "memcached")):
            for nid in diagram.nodes:
                if any(w in nid for w in ("cache", "redis")):
                    return nid

        return clean_id

    def _execute_tool(self, name: str, args: dict, diagram: DiagramState) -> Tuple[str, str]:
        """
        Executes a single tool on diagram with parameter alias normalization and returns (tool_result_str, natural_action_summary).
        """
        if not isinstance(args, dict):
            return "Invalid arguments", ""

        norm_name = str(name or "").strip().lower()

        if norm_name in ("add_or_update_node", "add_node", "update_node"):
            node_id = str(
                args.get("node_id")
                or args.get("id")
                or args.get("name")
                or args.get("label")
                or args.get("key")
                or args.get("identifier")
                or ""
            ).strip()
            label = str(
                args.get("label")
                or args.get("name")
                or args.get("title")
                or args.get("display_name")
                or node_id
            ).strip()
            category = str(
                args.get("category")
                or args.get("type")
                or args.get("cat")
                or args.get("kind")
                or args.get("component_type")
                or "service"
            ).strip()
            if not node_id:
                node_id = label.lower().replace(" ", "_")
            result = diagram.add_or_update_node(node_id=node_id, label=label, category=category)
            summary = f"Added {label}"
            return result, summary

        elif norm_name in ("connect_nodes", "connect", "add_edge", "link_nodes", "chain_nodes", "connect_chain"):
            # Check for multi-step chain parameter: e.g. chain=["frontend", "api", "backend"] or nodes=["A", "B", "C"]
            chain = args.get("chain") or args.get("nodes") or args.get("path") or args.get("steps")
            if isinstance(chain, list) and len(chain) >= 2:
                results = []
                summaries = []
                for i in range(len(chain) - 1):
                    src_item = str(chain[i]).strip()
                    dst_item = str(chain[i + 1]).strip()
                    src_id = self._resolve_node_id(src_item, diagram) or _sanitize_id(src_item)
                    dst_id = self._resolve_node_id(dst_item, diagram) or _sanitize_id(dst_item)
                    res = diagram.connect_nodes(source_id=src_id, target_id=dst_id, label=str(args.get("label") or ""))
                    results.append(res)
                    src_lbl = diagram.nodes[src_id].label if src_id in diagram.nodes else src_id
                    dst_lbl = diagram.nodes[dst_id].label if dst_id in diagram.nodes else dst_id
                    summaries.append(f"Connected {src_lbl} to {dst_lbl}")
                return "; ".join(results), ", ".join(summaries)

            src_raw = str(
                args.get("source_id")
                or args.get("source")
                or args.get("from")
                or args.get("src")
                or args.get("origin")
                or args.get("start")
                or args.get("source_node")
                or ""
            ).strip()
            dst_raw = str(
                args.get("target_id")
                or args.get("target")
                or args.get("to")
                or args.get("dst")
                or args.get("destination")
                or args.get("end")
                or args.get("target_node")
                or ""
            ).strip()
            via_raw = str(
                args.get("via")
                or args.get("in_between")
                or args.get("between")
                or args.get("through")
                or args.get("intermediate")
                or args.get("middle")
                or args.get("middleware")
                or args.get("gateway")
                or ""
            ).strip()
            edge_lbl = str(
                args.get("label")
                or args.get("edge_label")
                or args.get("protocol")
                or args.get("name")
                or ""
            ).strip()

            # Check if source_id or target_id itself contains chain syntax: "A -> B -> C"
            if not via_raw and ("->" in src_raw or "->" in dst_raw):
                full_chain_str = f"{src_raw} -> {dst_raw}" if ("->" in src_raw and "->" in dst_raw) else (src_raw if "->" in src_raw else dst_raw)
                parts = [p.strip() for p in full_chain_str.split("->") if p.strip()]
                if len(parts) >= 2:
                    return self._execute_tool("connect_nodes", {"chain": parts, "label": edge_lbl}, diagram)

            # If middle / via node is provided:
            if via_raw:
                src = self._resolve_node_id(src_raw, diagram) or _sanitize_id(src_raw)
                via = self._resolve_node_id(via_raw, diagram) or _sanitize_id(via_raw)
                dst = self._resolve_node_id(dst_raw, diagram) or _sanitize_id(dst_raw)

                # Ensure intermediate node has a nice category if newly created
                if via not in diagram.nodes:
                    cat = "gateway" if any(w in via_raw.lower() for w in ("api", "gateway", "proxy")) else "service"
                    diagram.add_or_update_node(node_id=via, label=via_raw.replace("_", " ").title(), category=cat)

                res1 = diagram.connect_nodes(source_id=src, target_id=via, label=edge_lbl or "HTTP/REST")
                res2 = diagram.connect_nodes(source_id=via, target_id=dst, label=edge_lbl or "Proxy/gRPC")
                src_lbl = diagram.nodes[src].label if src in diagram.nodes else src
                via_lbl = diagram.nodes[via].label if via in diagram.nodes else via
                dst_lbl = diagram.nodes[dst].label if dst in diagram.nodes else dst
                return f"{res1}; {res2}", f"Connected {src_lbl} to {via_lbl} and {via_lbl} to {dst_lbl}"

            src = self._resolve_node_id(src_raw, diagram)
            dst = self._resolve_node_id(dst_raw, diagram)

            result = diagram.connect_nodes(source_id=src, target_id=dst, label=edge_lbl)
            src_lbl = diagram.nodes[src].label if src in diagram.nodes else src
            dst_lbl = diagram.nodes[dst].label if dst in diagram.nodes else dst
            summary = f"Connected {src_lbl} to {dst_lbl}"
            return result, summary

        elif norm_name in ("remove_node", "delete_node"):
            node_id_raw = str(
                args.get("node_id")
                or args.get("id")
                or args.get("name")
                or args.get("label")
                or ""
            ).strip()
            node_id = self._resolve_node_id(node_id_raw, diagram)
            result = diagram.remove_node(node_id=node_id)
            summary = f"Removed {node_id}"
            return result, summary

        elif norm_name in ("reset_diagram", "clear_diagram", "clear_canvas", "reset"):
            result = diagram.reset_diagram()
            summary = "Reset diagram"
            return result, summary

        return "Unknown tool", ""

    def _extract_tools_from_text(self, text: str) -> List[Tuple[str, dict]]:
        """
        Parses JSON tool calls, graph structures, or markdown code blocks
        embedded in model text content by local SLMs.
        """
        found: List[Tuple[str, dict]] = []
        if not text:
            return found

        candidates: List[str] = []

        # 1. Search for markdown code blocks (e.g. ```json ... ```)
        code_blocks = re.findall(r'```(?:json)?\s*([\s\S]*?)\s*```', text, re.IGNORECASE)
        candidates.extend(code_blocks)
        # Strip code blocks to avoid duplicate scanning in raw text
        remaining_text = re.sub(r'```(?:json)?[\s\S]*?```', ' ', text, flags=re.IGNORECASE)

        # 2. Search for <tool_call>...</tool_call> or <tools>...</tools>
        xml_tools = re.findall(r'<(?:tool_call|tools|tool)>\s*([\s\S]*?)\s*</(?:tool_call|tools|tool)>', remaining_text, re.IGNORECASE)
        candidates.extend(xml_tools)
        remaining_text = re.sub(r'<(?:tool_call|tools|tool)>[\s\S]*?</(?:tool_call|tools|tool)>', ' ', remaining_text, flags=re.IGNORECASE)

        # 3. Scan for balanced top-level JSON objects/arrays directly in remaining text
        def find_json_segments(s: str) -> List[str]:
            segments: List[str] = []
            depth = 0
            start = -1
            in_str = False
            escape = False
            for i, c in enumerate(s):
                if c == '"' and not escape:
                    in_str = not in_str
                elif not in_str:
                    if c in ('{', '['):
                        if depth == 0:
                            start = i
                        depth += 1
                    elif c in ('}', ']'):
                        if depth > 0:
                            depth -= 1
                            if depth == 0 and start != -1:
                                segments.append(s[start:i+1])
                                start = -1
                if c == '\\' and not escape:
                    escape = True
                else:
                    escape = False
            return segments

        candidates.extend(find_json_segments(remaining_text))

        for cand in candidates:
            cand_str = cand.strip()
            if not cand_str:
                continue
            try:
                data = json.loads(cand_str)
            except Exception:
                try:
                    cleaned_cand = re.sub(r',\s*([\]}])', r'\1', cand_str)
                    data = json.loads(cleaned_cand)
                except Exception:
                    continue

            items = data if isinstance(data, list) else [data]
            for item in items:
                if not isinstance(item, dict):
                    continue

                # Check graph format: {"nodes": [...], "edges": [...]}
                if "nodes" in item or "edges" in item:
                    for n in item.get("nodes", []):
                        if isinstance(n, dict):
                            found.append(("add_or_update_node", {
                                "node_id": n.get("id") or n.get("node_id") or n.get("name"),
                                "label": n.get("label") or n.get("name") or n.get("id"),
                                "category": n.get("category") or n.get("type") or "service",
                            }))
                    for e in item.get("edges", []):
                        if isinstance(e, dict):
                            found.append(("connect_nodes", {
                                "source_id": e.get("source") or e.get("source_id") or e.get("from") or e.get("src"),
                                "target_id": e.get("target") or e.get("target_id") or e.get("to") or e.get("dst"),
                                "label": e.get("label") or e.get("protocol") or "",
                                "via": e.get("via") or e.get("in_between") or e.get("between") or "",
                                "chain": e.get("chain") or e.get("nodes") or None,
                            }))
                    continue

                # Check chain structure: {"chain": ["A", "B", "C"]}
                if "chain" in item and isinstance(item["chain"], list):
                    found.append(("connect_nodes", {"chain": item["chain"]}))
                    continue

                # Check standard tool structure: {"name": "...", "arguments"|"parameters": {...}}
                name = item.get("name") or item.get("function") or item.get("tool") or item.get("action")
                if isinstance(name, dict):
                    name = name.get("name")

                args = (
                    item.get("parameters")
                    or item.get("arguments")
                    or item.get("args")
                    or item.get("params")
                )
                if not args or not isinstance(args, dict):
                    args = {k: v for k, v in item.items() if k not in ("name", "function", "tool", "action", "type")}

                if name and isinstance(name, str):
                    found.append((name, args))
                elif "node_id" in item or "category" in item:
                    found.append(("add_or_update_node", item))
                elif ("source_id" in item or "source" in item or "from" in item) and ("target_id" in item or "target" in item or "to" in item):
                    found.append(("connect_nodes", item))

        return found

    def _fallback_extract_entities(self, user_text: str, model_reply: str, diagram: DiagramState) -> List[str]:
        """
        Fallback parser: When local SLM generates conversational text acknowledging architecture
        components without issuing formal tool_calls, or deflects with clarifying questions,
        extract and apply components and multi-step chains directly to the diagram.
        """
        combined = f"{user_text} {model_reply}".lower()
        actions: List[str] = []

        # 1. Check for canvas reset / clear intent
        if any(w in user_text.lower() for w in ("reset diagram", "clear canvas", "start over", "clear diagram", "wipe canvas", "delete all")):
            diagram.reset_diagram()
            return ["Reset diagram"]

        # 2. Known architectural entities map: (pattern, id, label, category)
        known_components = [
            (r"\bfrontend\b|\bfront end\b|\bclient\b|\bweb app\b|\breact\b|\bui\b|\bbrowser\b", "frontend", "Frontend UI", "client"),
            (r"\bapi gateway\b|\bgateway\b|\bapi\b|\bapi component\b|\bkong\b|\bnginx\b", "api_gateway", "API Gateway", "gateway"),
            (r"\bbackend\b|\bback end\b|\bserver\b|\bmicroservice\b|\bbackend api\b|\bbackend component\b|\bapi server\b", "backend", "Backend Service", "service"),
            (r"\bdatabase\b|\bpostgres\b|\bmysql\b|\bmongo\b|\bdb\b|\bsql\b", "database", "Database", "database"),
            (r"\bcache\b|\bredis\b|\bmemcached\b", "cache", "Redis Cache", "cache"),
            (r"\bqueue\b|\bkafka\b|\brabbitmq\b|\bsqs\b|\bevent bus\b", "queue", "Message Queue", "queue"),
            (r"\bauth\b|\bauthentication\b|\boauth\b|\bjwt\b|\bidentity\b", "auth", "Auth Service", "auth"),
            (r"\bstorage\b|\bs3\b|\bbucket\b|\bblob storage\b", "storage", "Object Storage", "storage"),
            (r"\bload balancer\b|\blb\b|\balb\b|\belb\b", "load_balancer", "Load Balancer", "gateway"),
        ]

        added_or_existing: List[str] = []
        for pattern, node_id, label, cat in known_components:
            if re.search(pattern, combined):
                resolved_id = self._resolve_node_id(node_id, diagram)
                if resolved_id not in diagram.nodes:
                    diagram.add_or_update_node(node_id=node_id, label=label, category=cat)
                    actions.append(f"Added {label}")
                    added_or_existing.append(node_id)
                else:
                    added_or_existing.append(resolved_id)

        # 3. Dynamic component extraction for custom service names: e.g. "add payment service" or "create search worker"
        custom_add_matches = re.findall(
            r"(?:add|create|insert|put|include|setup|deploy)\s+(?:a|an|the)?\s+([a-zA-Z0-9_\-\s]{2,28}?)(?:\s+(?:service|component|node|microservice|worker|layer|system))?(?=[,\.]|$|\s+(?:and|with|to|in))",
            user_text,
            re.IGNORECASE
        )
        for raw_name in custom_add_matches:
            clean_name = raw_name.strip()
            if not clean_name or len(clean_name) < 2 or clean_name.lower() in ("diagram", "canvas", "box", "node", "component", "service"):
                continue
            cand_id = _sanitize_id(clean_name)
            # check if already handled by known components
            if any(cand_id in k_id or k_id in cand_id for _, k_id, _, _ in known_components):
                continue
            resolved_id = self._resolve_node_id(cand_id, diagram)
            if resolved_id not in diagram.nodes:
                cand_label = clean_name.title()
                if not cand_label.lower().endswith("service") and not cand_label.lower().endswith("worker"):
                    cand_label = f"{cand_label} Service"
                diagram.add_or_update_node(node_id=cand_id, label=cand_label, category="service")
                actions.append(f"Added {cand_label}")
                added_or_existing.append(cand_id)

        # 4. Multi-step sandwich / chaining support:
        # e.g., "connect frontend with backend with api in between" or "connect frontend to backend via gateway"
        has_fe = "frontend" in added_or_existing or any("front" in nid for nid in diagram.nodes)
        has_gw = "api_gateway" in added_or_existing or any("gateway" in nid or "api" in nid or "load_balancer" in nid for nid in diagram.nodes)
        has_be = "backend" in added_or_existing or any("back" in nid for nid in diagram.nodes)

        fe_id = self._resolve_node_id("frontend", diagram) or "frontend"
        gw_id = self._resolve_node_id("api_gateway", diagram) or self._resolve_node_id("load_balancer", diagram) or "api_gateway"
        be_id = self._resolve_node_id("backend", diagram) or "backend"

        is_sandwich = any(k in user_text.lower() for k in ("in between", "between", "via api", "through api", "through gateway", "via gateway", "middle"))

        if has_fe and has_gw and has_be and is_sandwich:
            diagram.connect_nodes(fe_id, gw_id, "HTTP/REST")
            actions.append("Connected Frontend to API Gateway")
            diagram.connect_nodes(gw_id, be_id, "gRPC/Proxy")
            actions.append("Connected API Gateway to Backend Service")
        else:
            if has_fe and has_gw:
                diagram.connect_nodes(fe_id, gw_id, "HTTP/REST")
                actions.append("Connected Frontend to API Gateway")
            if has_gw and has_be:
                diagram.connect_nodes(gw_id, be_id, "gRPC/Proxy")
                actions.append("Connected API Gateway to Backend Service")
            elif has_fe and has_be and not has_gw:
                diagram.connect_nodes(fe_id, be_id, "HTTPS/REST")
                actions.append("Connected Frontend to Backend Service")

        has_db = "database" in added_or_existing or any("database" in nid or "db" in nid for nid in diagram.nodes)
        if has_be and has_db:
            db_id = self._resolve_node_id("database", diagram) or "database"
            diagram.connect_nodes(be_id, db_id, "TCP/Pool")
            actions.append("Connected Backend to Database")

        has_cache = "cache" in added_or_existing or any("cache" in nid or "redis" in nid for nid in diagram.nodes)
        if has_be and has_cache:
            cache_id = self._resolve_node_id("cache", diagram) or "cache"
            diagram.connect_nodes(be_id, cache_id, "TCP/Memory")
            actions.append("Connected Backend to Cache")

        has_queue = "queue" in added_or_existing or any("queue" in nid or "kafka" in nid for nid in diagram.nodes)
        if has_be and has_queue:
            queue_id = self._resolve_node_id("queue", diagram) or "queue"
            diagram.connect_nodes(be_id, queue_id, "Pub/Sub")
            actions.append("Connected Backend to Queue")

        has_auth = "auth" in added_or_existing or any("auth" in nid for nid in diagram.nodes)
        if has_gw and has_auth:
            auth_id = self._resolve_node_id("auth", diagram) or "auth"
            diagram.connect_nodes(gw_id, auth_id, "Auth Verify")
            actions.append("Connected API Gateway to Auth Service")

        # 5. Generalized chain detection: e.g. "connect X with Z with Y in between"
        sandwich_match = re.search(
            r"connect\s+(?:the\s+)?([a-zA-Z0-9_\-\s]+?)\s+(?:with|to|and)\s+(?:the\s+)?([a-zA-Z0-9_\-\s]+?)\s+(?:with|via|through|having)\s+(?:the\s+)?([a-zA-Z0-9_\-\s]+?)\s+in\s+between",
            user_text,
            re.IGNORECASE
        )
        if sandwich_match and not (has_fe and has_gw and has_be):
            c1_raw = sandwich_match.group(1).strip()
            c2_raw = sandwich_match.group(2).strip()
            c_mid_raw = sandwich_match.group(3).strip()
            c1_id = self._resolve_node_id(c1_raw, diagram) or _sanitize_id(c1_raw)
            c2_id = self._resolve_node_id(c2_raw, diagram) or _sanitize_id(c2_raw)
            cmid_id = self._resolve_node_id(c_mid_raw, diagram) or _sanitize_id(c_mid_raw)
            diagram.connect_nodes(c1_id, cmid_id, "HTTP/REST")
            diagram.connect_nodes(cmid_id, c2_id, "Proxy")
            c1_lbl = diagram.nodes[c1_id].label if c1_id in diagram.nodes else c1_id
            cmid_lbl = diagram.nodes[cmid_id].label if cmid_id in diagram.nodes else cmid_id
            c2_lbl = diagram.nodes[c2_id].label if c2_id in diagram.nodes else c2_id
            actions.append(f"Connected {c1_lbl} to {cmid_lbl}")
            actions.append(f"Connected {cmid_lbl} to {c2_lbl}")

        return actions

    def _synthesize_natural_reply(self, raw_reply: str, actions: List[str]) -> str:
        """
        Strips raw JSON blocks / tool calls from reply and returns a clean, warm conversational sentence.
        Guarantees no SLM deflections ('I cannot visualize diagrams', 'What would you like to name it?') reach the user.
        """
        cleaned = re.sub(r'```(?:json)?[\s\S]*?```', '', raw_reply or "").strip()
        cleaned = re.sub(r'\{[^{}]*"(?:name|function|parameters|arguments)"[^{}]*\}', '', cleaned).strip()
        cleaned = re.sub(r'\{[\s\S]*?\}', '', cleaned).strip()
        cleaned = re.sub(r'[\[\]]', '', cleaned).strip()
        cleaned = re.sub(r'[\*#`~]', '', cleaned).strip()
        # Convert snake_case IDs into spoken words
        cleaned = re.sub(r'\b([a-zA-Z]+)_([a-zA-Z]+)\b', r'\1 \2', cleaned)
        cleaned = re.sub(r'\s+', ' ', cleaned).strip(' \t\n\r"\'')

        deflection_signals = (
            "can't visualize", "cannot visualize", "can not visualize",
            "can't draw", "cannot draw", "can not draw",
            "can't display", "cannot display", "can not display",
            "cannot create diagrams", "can't create diagrams",
            "what would you like to name", "how would you like to name",
            "where would you like to place", "as an ai", "language model",
            "text-based", "i don't have the ability", "i do not have the ability",
        )
        is_deflection = any(sig in cleaned.lower() for sig in deflection_signals)

        has_tool_syntax = any(
            k in cleaned.lower()
            for k in ('"node_id"', '"category"', '"source_id"', 'add_or_update_node', 'connect_nodes', 'remove_node', 'reset_diagram')
        )

        # If model gave a valid conversational sentence that is NOT a deflection and has no tool syntax, use it
        if len(cleaned) >= 8 and not has_tool_syntax and not is_deflection and not actions:
            if not cleaned.endswith(('.', '!', '?')):
                cleaned += '.'
            return cleaned

        # Natural fallback synthesis based on actions
        if any("reset" in a.lower() for a in actions):
            return "I've cleared the canvas. What architecture are we building today?"

        added_items = [
            a.replace("Added ", "").strip()
            for a in actions
            if a.startswith("Added ")
        ]
        connections = [
            a for a in actions if a.startswith("Connected ")
        ]

        if added_items:
            unique_items = list(dict.fromkeys(added_items))
            if "API Gateway" in unique_items and any("Backend" in x for x in unique_items):
                return "I've placed the API Gateway in front of your backend service. Want to add a database or cache next?"
            elif "Database" in unique_items:
                return "I've wired up the database to your backend. What other services should we connect?"
            elif any("Cache" in x or "Redis" in x for x in unique_items):
                return "Added the caching layer next to your backend service. Ready for the next piece?"
            elif any("Queue" in x or "Kafka" in x for x in unique_items):
                return "I've connected the message queue for asynchronous event processing."
            elif len(unique_items) == 1:
                return f"Got it, I've added {unique_items[0]} to your diagram. What should we connect to it?"
            elif len(unique_items) == 2:
                return f"I've added {unique_items[0]} and {unique_items[1]} to the architecture. Want to connect them?"
            else:
                items_str = f"{', '.join(unique_items[:-1])}, and {unique_items[-1]}"
                return f"I've updated your diagram with {items_str}. What should we add next?"

        if connections:
            if len(connections) >= 2 and any("API Gateway" in c for c in connections):
                return "I've placed the API Gateway between your frontend and backend services. What should we connect next?"
            elif len(connections) >= 2:
                return "I've updated the connections between your services. What's next?"
            first_conn = connections[0].replace("Connected ", "")
            parts = first_conn.split(" to ")
            if len(parts) == 2:
                return f"I've linked {parts[0]} directly to {parts[1]}. Looking solid."
            return "I've updated the connections between your services. What's next?"

        if is_deflection:
            return "I'm ready to update your live architecture diagram. Which components should we add or connect?"

        if len(cleaned) >= 8 and not has_tool_syntax:
            if not cleaned.endswith(('.', '!', '?')):
                cleaned += '.'
            return cleaned

        return "Got it—I've updated the architecture diagram. What should we design next?"

    async def chat(
        self,
        user_text: str,
        diagram: DiagramState,
        on_diagram_change: Optional[Callable[[], None]] = None
    ) -> str:
        """
        Sends user message to Ollama with tool definitions, executes any tool calls
        against diagram_state, updates the client, and returns concise voice reply.
        """
        self.conversation_history.append({"role": "user", "content": user_text})

        payload = {
            "model": self.model,
            "messages": self.conversation_history,
            "tools": OLLAMA_TOOLS,
            "stream": False,
            "options": {
                "temperature": 0.2,
            }
        }

        data = None
        used_tools = True
        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                res = await client.post(f"{self.host}/api/chat", json=payload)
                if res.status_code in (400, 500) and "tools" in res.text.lower():
                    # Local SLM might not support Ollama's native tools parameter; retry without tools
                    logger.warning(
                        "Ollama HTTP %d with tools payload: %s. Retrying prompt without native tools...",
                        res.status_code, res.text[:120]
                    )
                    payload_no_tools = {
                        "model": self.model,
                        "messages": self.conversation_history,
                        "stream": False,
                        "options": {"temperature": 0.2}
                    }
                    res = await client.post(f"{self.host}/api/chat", json=payload_no_tools)
                    used_tools = False

                res.raise_for_status()
                data = res.json()
        except httpx.HTTPStatusError as e:
            status = e.response.status_code
            resp_snippet = e.response.text[:200].strip()
            logger.error("Ollama HTTP %d error: %s (model: %s, host: %s)", status, resp_snippet, self.model, self.host)
            if status == 404:
                return f"Model '{self.model}' was not found in Ollama. Please run: ollama pull {self.model}"
            elif "out of memory" in resp_snippet.lower() or "cuda" in resp_snippet.lower():
                return f"Ollama GPU memory exhausted for '{self.model}'. Consider switching to a lighter model."
            else:
                return f"Ollama error (HTTP {status}): {resp_snippet[:100]}."
        except httpx.ConnectTimeout as e:
            logger.error("Ollama connection timed out at %s: %s", self.host, e)
            return f"Ollama connection timed out after 45s at {self.host}."
        except httpx.ConnectError as e:
            logger.error("Ollama connection refused at %s: %s", self.host, e)
            return f"Cannot reach Ollama at {self.host} (connection refused). Please ensure Ollama is running ('ollama serve')."
        except httpx.ReadTimeout as e:
            logger.error("Ollama read timed out for model %s: %s", self.model, e)
            return f"Ollama timed out while waiting for a response from '{self.model}'."
        except Exception as e:
            import traceback
            logger.error("Ollama API request failed: %s\n%s", e, traceback.format_exc())
            return f"Ollama request failed: {str(e)[:120]}."

        if not isinstance(data, dict):
            logger.error("Ollama returned invalid payload (non-dict): %s", data)
            return "Ollama returned an invalid response format."

        message = data.get("message")
        if not isinstance(message, dict):
            message = {}

        tool_calls = message.get("tool_calls") or []
        content = str(message.get("content") or "").strip()

        executed_actions: List[str] = []
        diagram_changed = False

        # 1. Execute formal tool_calls if returned natively by Ollama API
        if tool_calls:
            for call in tool_calls:
                if not isinstance(call, dict):
                    continue
                func = call.get("function") if isinstance(call.get("function"), dict) else {}
                name = func.get("name") or call.get("name")
                args = func.get("arguments") or call.get("arguments") or call.get("parameters") or {}
                if isinstance(args, str):
                    try:
                        args = json.loads(args)
                    except Exception:
                        args = {}
                try:
                    result_text, action_summary = self._execute_tool(str(name or ""), args, diagram)
                    if action_summary:
                        executed_actions.append(action_summary)
                        diagram_changed = True
                except Exception as tool_err:
                    logger.warning("Error executing tool %s: %s", name, tool_err)

        # 2. Check for any tool calls embedded directly as JSON/graphs in content
        if not diagram_changed and content:
            content_tools = self._extract_tools_from_text(content)
            for name, args in content_tools:
                try:
                    result_text, action_summary = self._execute_tool(name, args, diagram)
                    if action_summary:
                        executed_actions.append(action_summary)
                        diagram_changed = True
                except Exception as tool_err:
                    logger.warning("Error executing content tool %s: %s", name, tool_err)

        # 2b. Fallback: If SLM spoke about components without calling tools, extract entities deterministically
        if not diagram_changed:
            try:
                fallback_actions = self._fallback_extract_entities(user_text, content, diagram)
                if fallback_actions:
                    executed_actions.extend(fallback_actions)
                    diagram_changed = True
            except Exception as fb_err:
                logger.warning("Fallback entity extraction notice: %s", fb_err)

        if diagram_changed and on_diagram_change:
            on_diagram_change()

        raw_reply = content

        # 3. Synthesize natural human reply (guaranteed NO raw tool JSON)
        clean_reply = self._synthesize_natural_reply(raw_reply, executed_actions)
        clean_reply = clean_reply.replace("*", "").replace("#", "").replace("`", "").strip()

        self.conversation_history.append({"role": "assistant", "content": clean_reply})

        # Cap conversation context to last 20 messages to prevent unbounded token growth
        if len(self.conversation_history) > 25:
            self.conversation_history = [self.conversation_history[0]] + self.conversation_history[-20:]

        return clean_reply or "Got it—I've updated the architecture diagram."

    def reset(self) -> None:
        self.conversation_history = [{"role": "system", "content": self.SYSTEM_PROMPT}]


def _configure_espeak_ng() -> None:
    """Configures espeak-ng library path for phonemizer on Windows if needed."""
    # 1. Try bundled espeakng-loader if installed
    try:
        import espeakng_loader
        lib_path = espeakng_loader.get_library_path()
        if lib_path and os.path.exists(lib_path):
            if "PHONEMIZER_ESPEAK_LIBRARY" not in os.environ:
                os.environ["PHONEMIZER_ESPEAK_LIBRARY"] = lib_path
            p_dir = os.path.dirname(lib_path)
            if "PHONEMIZER_ESPEAK_PATH" not in os.environ:
                os.environ["PHONEMIZER_ESPEAK_PATH"] = p_dir
            if p_dir not in os.environ.get("PATH", ""):
                os.environ["PATH"] = f"{p_dir};{os.environ.get('PATH', '')}"
            logger.info("Auto-configured espeakng-loader library at: %s", lib_path)
            return
    except Exception:
        pass

    if "PHONEMIZER_ESPEAK_LIBRARY" in os.environ and os.path.exists(os.environ["PHONEMIZER_ESPEAK_LIBRARY"]):
        return

    custom_path = os.getenv("ESPEAK_LIBRARY_PATH")
    if custom_path and os.path.exists(custom_path):
        os.environ["PHONEMIZER_ESPEAK_LIBRARY"] = custom_path
        c_dir = os.path.dirname(custom_path)
        os.environ["PHONEMIZER_ESPEAK_PATH"] = c_dir
        if c_dir not in os.environ.get("PATH", ""):
            os.environ["PATH"] = f"{c_dir};{os.environ.get('PATH', '')}"
        logger.info("Using configured espeak-ng library: %s", custom_path)
        return

    if os.name == "nt":
        import shutil
        espeak_bin = shutil.which("espeak-ng") or shutil.which("espeak")
        common_candidates = [
            r"C:\Program Files\eSpeak NG\libespeak-ng.dll",
            r"C:\Program Files\eSpeak NG\espeak-ng.dll",
            r"C:\Program Files (x86)\eSpeak NG\libespeak-ng.dll",
            r"C:\Program Files (x86)\eSpeak NG\espeak-ng.dll",
            r"C:\eSpeak NG\libespeak-ng.dll",
            r"C:\eSpeak NG\espeak-ng.dll",
            os.path.expandvars(r"%LOCALAPPDATA%\Programs\eSpeak NG\libespeak-ng.dll"),
            os.path.expandvars(r"%LOCALAPPDATA%\Programs\eSpeak NG\espeak-ng.dll"),
            os.path.expandvars(r"%USERPROFILE%\scoop\apps\espeak-ng\current\libespeak-ng.dll"),
            os.path.expandvars(r"%USERPROFILE%\scoop\apps\espeak-ng\current\espeak-ng.dll"),
            r"C:\ProgramData\chocolatey\lib\espeak-ng\tools\libespeak-ng.dll",
        ]
        if espeak_bin:
            bin_dir = os.path.dirname(espeak_bin)
            common_candidates.insert(0, os.path.join(bin_dir, "libespeak-ng.dll"))
            common_candidates.insert(1, os.path.join(bin_dir, "espeak-ng.dll"))

        for candidate in common_candidates:
            if candidate and os.path.exists(candidate):
                os.environ["PHONEMIZER_ESPEAK_LIBRARY"] = candidate
                c_dir = os.path.dirname(candidate)
                os.environ["PHONEMIZER_ESPEAK_PATH"] = c_dir
                if c_dir not in os.environ.get("PATH", ""):
                    os.environ["PATH"] = f"{c_dir};{os.environ.get('PATH', '')}"
                logger.info("Auto-detected espeak-ng library at: %s", candidate)
                break


class KokoroTTS:
    """Offline speech synthesizer using Kokoro TTS."""

    def __init__(self, voice: str = KOKORO_VOICE) -> None:
        self.voice = voice
        self._pipeline = None

    def _load_pipeline(self) -> Any:
        if self._pipeline is None:
            try:
                _configure_espeak_ng()
                from kokoro import KPipeline
                logger.info("Loading Kokoro TTS pipeline (voice='%s')...", self.voice)
                self._pipeline = KPipeline(lang_code='a')  # American English
                logger.info("Kokoro TTS pipeline loaded successfully.")
            except Exception as e:
                import traceback
                logger.error(
                    "Kokoro TTS pipeline could not be loaded (%s). If on Windows, ensure espeak-ng is installed:\n%s",
                    e,
                    traceback.format_exc(),
                )
                self._pipeline = None
        return self._pipeline

    def synthesize_wav(self, text: str) -> Optional[bytes]:
        """Synthesizes text into 24kHz WAV audio bytes."""
        clean_text = re.sub(r'[\*#`~_\[\]\(\)\{\}\<\>]', ' ', text or "").strip()
        clean_text = re.sub(r'\s+', ' ', clean_text).strip()
        if not clean_text:
            return None

        pipeline = self._load_pipeline()
        if pipeline is None:
            logger.warning(
                "Kokoro TTS pipeline unavailable (espeak-ng not configured); skipping backend audio generation for: '%s'",
                clean_text[:60]
            )
            return None

        try:
            generator = pipeline(clean_text, voice=self.voice, speed=1.0, split_pattern=r'\n+')
            audio_segments = []
            for _, _, audio in generator:
                if audio is not None and len(audio) > 0:
                    audio_segments.append(audio)

            if not audio_segments:
                logger.warning("Kokoro TTS generator yielded no audio chunks for: %s", clean_text[:60])
                return None

            combined_audio = np.concatenate(audio_segments)
            buf = io.BytesIO()
            if sf is not None:
                sf.write(buf, combined_audio, 24000, format="WAV")
            else:
                # Fallback to standard library wave module with 16-bit PCM conversion
                int16_audio = (np.clip(combined_audio, -1.0, 1.0) * 32767).astype(np.int16)
                with wave.open(buf, "wb") as wf:
                    wf.setnchannels(1)
                    wf.setsampwidth(2)
                    wf.setframerate(24000)
                    wf.writeframes(int16_audio.tobytes())

            wav_bytes = buf.getvalue()
            logger.info("Kokoro TTS synthesized %d audio bytes (WAV 24kHz) for: %s", len(wav_bytes), clean_text[:60])
            return wav_bytes
        except Exception as e:
            import traceback
            logger.error("Kokoro TTS synthesis error for text '%s': %s\n%s", clean_text[:60], e, traceback.format_exc())
            return None
