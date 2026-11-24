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

from backend.diagram_state import DiagramState, OLLAMA_TOOLS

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

    def _execute_tool(self, name: str, args: dict, diagram: DiagramState) -> Tuple[str, str]:
        """
        Executes a single tool on diagram and returns (tool_result_str, natural_action_summary).
        """
        if not isinstance(args, dict):
            return "Invalid arguments", ""

        if name == "add_or_update_node":
            node_id = str(args.get("node_id") or "").strip()
            label = str(args.get("label") or node_id).strip()
            category = str(args.get("category") or "service").strip()
            if not node_id:
                node_id = label.lower().replace(" ", "_")
            result = diagram.add_or_update_node(node_id=node_id, label=label, category=category)
            summary = f"Added {label}"
            return result, summary

        elif name == "connect_nodes":
            src = str(args.get("source_id") or "").strip()
            dst = str(args.get("target_id") or "").strip()
            edge_lbl = str(args.get("label") or "").strip()
            result = diagram.connect_nodes(source_id=src, target_id=dst, label=edge_lbl)
            src_lbl = diagram.nodes[src].label if src in diagram.nodes else src
            dst_lbl = diagram.nodes[dst].label if dst in diagram.nodes else dst
            summary = f"Connected {src_lbl} to {dst_lbl}"
            return result, summary

        elif name == "remove_node":
            node_id = str(args.get("node_id") or "").strip()
            result = diagram.remove_node(node_id=node_id)
            summary = f"Removed {node_id}"
            return result, summary

        elif name == "reset_diagram":
            result = diagram.reset_diagram()
            summary = "Reset diagram"
            return result, summary

        return "Unknown tool", ""

    def _extract_tools_from_text(self, text: str) -> List[Tuple[str, dict]]:
        """Parses any raw JSON tool calls embedded directly in text content."""
        found: List[Tuple[str, dict]] = []
        if not text:
            return found

        pattern = r'\{[^{}]*"(?:name|function)"\s*:\s*"(?:add_or_update_node|connect_nodes|remove_node|reset_diagram)"[^{}]*\}'
        for match in re.finditer(pattern, text):
            try:
                item = json.loads(match.group(0))
                name = item.get("name") or item.get("function")
                args = item.get("parameters") or item.get("arguments") or item.get("args") or {k: v for k, v in item.items() if k not in ("name", "function")}
                if name and isinstance(args, dict):
                    found.append((name, args))
            except Exception:
                pass
        return found

    def _fallback_extract_entities(self, user_text: str, model_reply: str, diagram: DiagramState) -> List[str]:
        """
        Fallback parser: When the local SLM generates conversational text acknowledging architecture
        components without issuing formal tool_calls, extract and apply the components to diagram.
        """
        combined = f"{user_text} {model_reply}".lower()
        actions: List[str] = []

        # Check for reset
        if any(w in user_text.lower() for w in ("reset diagram", "clear canvas", "start over", "clear diagram")):
            diagram.reset_diagram()
            return ["Reset diagram"]

        # Known architectural entities map: (pattern, id, label, category, description)
        known_components = [
            (r"\bfrontend\b|\bclient\b|\bweb app\b|\breact\b", "frontend", "Frontend UI", "client", "Client Web Application"),
            (r"\bapi gateway\b|\bgateway\b|\bapi\b", "api_gateway", "API Gateway", "gateway", "API Gateway & Router"),
            (r"\bbackend\b|\bserver\b|\bmicroservice\b|\bbackend api\b", "backend", "Backend Service", "service", "Backend Application Service"),
            (r"\bdatabase\b|\bpostgres\b|\bmysql\b|\bmongo\b|\bdb\b", "database", "Database", "database", "Primary Relational/NoSQL Database"),
            (r"\bcache\b|\bredis\b|\bmemcached\b", "cache", "Redis Cache", "cache", "In-Memory Data Cache"),
            (r"\bqueue\b|\bkafka\b|\brabbitmq\b|\bsqs\b", "queue", "Message Queue", "queue", "Asynchronous Event Queue"),
            (r"\bauth\b|\bauthentication\b|\boauth\b", "auth", "Auth Service", "auth", "Identity & Auth Service"),
            (r"\bstorage\b|\bs3\b|\bbucket\b", "storage", "Object Storage", "storage", "Cloud Object Storage"),
        ]

        added_nodes: List[str] = []
        for pattern, node_id, label, cat, desc in known_components:
            if re.search(pattern, combined):
                diagram.add_or_update_node(node_id, label, cat, desc)
                added_nodes.append(node_id)
                actions.append(f"Added {label}")

        # Derive logical connections if multiple components exist
        if "frontend" in added_nodes and "api_gateway" in added_nodes:
            diagram.connect_nodes("frontend", "api_gateway", "HTTP/REST")
            actions.append("Connected Frontend to API Gateway")
        if "api_gateway" in added_nodes and "backend" in added_nodes:
            diagram.connect_nodes("api_gateway", "backend", "gRPC/Proxy")
            actions.append("Connected API Gateway to Backend Service")
        elif "frontend" in added_nodes and "backend" in added_nodes and "api_gateway" not in added_nodes:
            diagram.connect_nodes("frontend", "backend", "HTTPS/REST")
            actions.append("Connected Frontend to Backend Service")

        if "backend" in added_nodes and "database" in added_nodes:
            diagram.connect_nodes("backend", "database", "TCP/Pool")
            actions.append("Connected Backend to Database")
        elif "database" in added_nodes and "backend" in diagram.nodes:
            diagram.connect_nodes("backend", "database", "TCP/Pool")
            actions.append("Connected Backend to Database")

        if "backend" in added_nodes and "cache" in added_nodes:
            diagram.connect_nodes("backend", "cache", "TCP/Memory")
            actions.append("Connected Backend to Cache")

        if "backend" in added_nodes and "queue" in added_nodes:
            diagram.connect_nodes("backend", "queue", "Pub/Sub")
            actions.append("Connected Backend to Queue")

        return actions

    def _synthesize_natural_reply(self, raw_reply: str, actions: List[str]) -> str:
        """
        Strips raw JSON blocks / tool calls from reply and returns a clean, warm conversational sentence.
        If only JSON was returned, constructs a natural confirmation from architectural actions.
        """
        cleaned = re.sub(r'```(?:json)?[\s\S]*?```', '', raw_reply or "").strip()
        cleaned = re.sub(r'\{[^{}]*"(?:name|function|parameters|arguments)"[^{}]*\}', '', cleaned).strip()
        cleaned = re.sub(r'\{[\s\S]*?\}', '', cleaned).strip()
        cleaned = re.sub(r'[\[\]]', '', cleaned).strip()
        cleaned = re.sub(r'[\*#`~]', '', cleaned).strip()
        # Convert snake_case IDs into spoken words
        cleaned = re.sub(r'\b([a-zA-Z]+)_([a-zA-Z]+)\b', r'\1 \2', cleaned)
        cleaned = re.sub(r'\s+', ' ', cleaned).strip(' \t\n\r"\'')

        has_tool_syntax = any(
            k in cleaned.lower()
            for k in ('"node_id"', '"category"', '"source_id"', 'add_or_update_node', 'connect_nodes', 'remove_node', 'reset_diagram')
        )
        if len(cleaned) >= 8 and not has_tool_syntax:
            # Avoid dry execution list echoes like "Added frontend UI. Connected frontend..."
            if not (cleaned.lower().startswith("added ") and "connected " in cleaned.lower()):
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
            first_conn = connections[0].replace("Connected ", "")
            parts = first_conn.split(" to ")
            if len(parts) == 2:
                return f"I've linked {parts[0]} directly to {parts[1]}. Looking solid."
            return "I've updated the connections between your services. What's next?"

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

        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                res = await client.post(f"{self.host}/api/chat", json=payload)
                res.raise_for_status()
                data = res.json()
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 404:
                err_msg = f"Model '{self.model}' was not found in Ollama. Please run: ollama pull {self.model}"
                logger.error(err_msg)
                return err_msg
            resp_text = e.response.text
            if "unable to allocate CUDA" in resp_text or "out of memory" in resp_text.lower():
                err_msg = f"Ollama GPU memory exhausted loading '{self.model}'. Consider switching OLLAMA_MODEL to a lighter model (e.g. 'llama3.2:3b')."
                logger.error(err_msg)
                return err_msg
            logger.error("Ollama HTTP %d error: %s", e.response.status_code, resp_text)
            return f"Ollama error: HTTP {e.response.status_code}. Check if model '{self.model}' is available."
        except (httpx.ConnectError, httpx.ConnectTimeout) as e:
            err_msg = f"Cannot reach Ollama at {self.host}. Please ensure Ollama is running ('ollama serve')."
            logger.error(err_msg)
            return err_msg
        except Exception as e:
            logger.error("Ollama API request failed: %s", e)
            return "I couldn't reach the local Ollama instance. Please make sure Ollama is running."

        message = data.get("message", {})
        tool_calls = message.get("tool_calls") or []
        content = (message.get("content") or "").strip()

        executed_actions: List[str] = []
        diagram_changed = False

        # 1. Execute formal tool_calls if returned by Ollama API
        if tool_calls:
            self.conversation_history.append(message)
            for call in tool_calls:
                func = call.get("function", {})
                name = func.get("name")
                args = func.get("arguments", {})
                if isinstance(args, str):
                    try:
                        args = json.loads(args)
                    except Exception:
                        args = {}
                result_text, action_summary = self._execute_tool(name, args, diagram)
                if action_summary:
                    executed_actions.append(action_summary)
                    diagram_changed = True
                self.conversation_history.append({
                    "role": "tool",
                    "content": result_text
                })

        # 2. Check for any tool calls embedded directly as JSON in content
        content_tools = self._extract_tools_from_text(content)
        for name, args in content_tools:
            result_text, action_summary = self._execute_tool(name, args, diagram)
            if action_summary:
                executed_actions.append(action_summary)
                diagram_changed = True

        # 2b. Fallback: If SLM spoke about components without calling tools, extract entities deterministically
        if not diagram_changed:
            fallback_actions = self._fallback_extract_entities(user_text, content, diagram)
            if fallback_actions:
                executed_actions.extend(fallback_actions)
                diagram_changed = True

        if diagram_changed and on_diagram_change:
            on_diagram_change()

        # 3. Follow-up turn if formal tool_calls were executed
        if tool_calls:
            follow_up_payload = {
                "model": self.model,
                "messages": self.conversation_history,
                "stream": False,
                "options": {"temperature": 0.3}
            }
            try:
                async with httpx.AsyncClient(timeout=45.0) as client:
                    res2 = await client.post(f"{self.host}/api/chat", json=follow_up_payload)
                    res2.raise_for_status()
                    data2 = res2.json()
                    raw_reply = data2.get("message", {}).get("content", "").strip()
            except Exception as e:
                logger.error("Ollama follow-up call failed: %s", e)
                raw_reply = ""
        else:
            raw_reply = content

        # 4. Synthesize natural human reply (guaranteed NO raw tool JSON)
        clean_reply = self._synthesize_natural_reply(raw_reply, executed_actions)
        clean_reply = clean_reply.replace("*", "").replace("#", "").replace("`", "").strip()

        self.conversation_history.append({"role": "assistant", "content": clean_reply})

        # Cap conversation context to last 20 messages to prevent unbounded token growth
        if len(self.conversation_history) > 25:
            self.conversation_history = [self.conversation_history[0]] + self.conversation_history[-20:]

        return clean_reply or "Got it."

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

    if "PHONEMIZER_ESPEAK_LIBRARY" in os.environ:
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
        common_candidates = [
            r"C:\Program Files\eSpeak NG\libespeak-ng.dll",
            r"C:\Program Files\eSpeak NG\espeak-ng.dll",
            r"C:\Program Files (x86)\eSpeak NG\libespeak-ng.dll",
            r"C:\Program Files (x86)\eSpeak NG\espeak-ng.dll",
            r"C:\eSpeak NG\libespeak-ng.dll",
            r"C:\eSpeak NG\espeak-ng.dll",
        ]
        for candidate in common_candidates:
            if os.path.exists(candidate):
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
                logger.warning("Kokoro TTS not available (%s):\n%s", e, traceback.format_exc())
                self._pipeline = None
        return self._pipeline

    def synthesize_wav(self, text: str) -> Optional[bytes]:
        """Synthesizes text into 24kHz WAV audio bytes."""
        clean_text = text.replace("*", "").replace("#", "").replace("`", "").strip()
        if not clean_text:
            return None

        pipeline = self._load_pipeline()
        if pipeline is None:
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
            logger.error("Kokoro synthesis error: %s\n%s", e, traceback.format_exc())
            return None
