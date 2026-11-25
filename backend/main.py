"""
main.py - FastAPI WebSocket and HTTP Server for NodeVox.
Exposes:
- GET /health: Health status and configuration metadata
- WS /ws/voice: Full-duplex WebSocket for streaming 16kHz audio, diagram state, and TTS
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import time
from typing import Optional, Dict, List, Any, Set, Tuple
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Query, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend.diagram_state import DiagramState
from backend.voice_engine import (
    VADBuffer,
    FasterWhisperSTT,
    OllamaAgent,
    KokoroTTS,
    WHISPER_MODEL,
    WHISPER_COMPUTE_TYPE,
    OLLAMA_HOST,
    OLLAMA_MODEL,
    VAD_SILENCE_THRESHOLD_SEC,
    KOKORO_VOICE,
)

logger = logging.getLogger("nodevox.server")
logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="NodeVox Backend",
    description="Local-first voice thinking partner and live diagram generator",
    version="1.0.0",
)

# Resolve CORS configuration via ALLOWED_ORIGINS env var
raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
if raw_origins == "*":
    allowed_origins = ["*"]
else:
    allowed_origins = [orig.strip() for orig in raw_origins.split(",") if orig.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Shared singletons for speech-to-text and text-to-speech
shared_stt = FasterWhisperSTT(model_size=WHISPER_MODEL, compute_type=WHISPER_COMPUTE_TYPE)
shared_tts = KokoroTTS(voice=KOKORO_VOICE)

# Per-user in-memory multi-canvas store: user_id -> {canvas_id -> DiagramState}
user_canvas_states: Dict[str, Dict[str, DiagramState]] = {}
user_active_canvas: Dict[str, str] = {}
user_connections: Dict[str, Set[WebSocket]] = {}


def get_or_create_user_canvas(user_id: Optional[str], canvas_id: Optional[str]) -> Tuple[DiagramState, str, str]:
    """
    Returns (diagram_state, clean_user_id, clean_canvas_id) strictly scoped to user_id.
    Ensures state is partitioned per user and no two users ever share or mutate the same diagram.
    """
    uid = str(user_id or "guest_default").strip() or "guest_default"
    cid = str(canvas_id or "default").strip() or "default"
    if uid not in user_canvas_states:
        user_canvas_states[uid] = {}
    if cid not in user_canvas_states[uid]:
        user_canvas_states[uid][cid] = DiagramState()
    user_active_canvas[uid] = cid
    return user_canvas_states[uid][cid], uid, cid


def get_user_active_canvas(user_id: Optional[str]) -> str:
    """Returns the active canvas ID for the given user, defaulting to 'default'."""
    uid = str(user_id or "guest_default").strip() or "guest_default"
    return user_active_canvas.get(uid, "default")


def set_user_active_canvas(user_id: Optional[str], canvas_id: Optional[str]) -> str:
    """Sets the active canvas ID for the given user and returns the clean canvas ID."""
    uid = str(user_id or "guest_default").strip() or "guest_default"
    cid = str(canvas_id or "default").strip() or "default"
    user_active_canvas[uid] = cid
    return cid


def register_user_ws(user_id: str, websocket: WebSocket) -> None:
    if user_id not in user_connections:
        user_connections[user_id] = set()
    user_connections[user_id].add(websocket)


def unregister_user_ws(user_id: str, websocket: WebSocket) -> None:
    if user_id in user_connections:
        user_connections[user_id].discard(websocket)
        if not user_connections[user_id]:
            del user_connections[user_id]


class PromptRequest(BaseModel):
    text: Optional[str] = None
    prompt: Optional[str] = None
    canvas_id: Optional[str] = None
    user_id: Optional[str] = None
    input_mode: Optional[str] = "text"


class CanvasSyncRequest(BaseModel):
    canvas_id: str
    user_id: Optional[str] = None
    nodes: Optional[List[Dict[str, Any]]] = None
    edges: Optional[List[Dict[str, Any]]] = None


async def broadcast_diagram_to_user(user_id: str, diagram_dict: Optional[dict] = None, canvas_id: Optional[str] = None) -> None:
    """Pushes latest diagram state over WebSocket strictly to connected clients belonging to user_id."""
    clean_uid = str(user_id or "").strip()
    if not clean_uid or clean_uid not in user_connections:
        return
    cid = canvas_id or user_active_canvas.get(clean_uid, "default")
    if diagram_dict is None:
        diag, _, cid = get_or_create_user_canvas(clean_uid, cid)
        diagram_dict = diag.to_dict()
    payload = json.dumps({
        "type": "diagram_update",
        "diagram": diagram_dict,
        "canvas_id": cid,
        "user_id": clean_uid,
    })
    disconnected = set()
    for ws in list(user_connections[clean_uid]):
        try:
            await ws.send_text(payload)
        except Exception:
            disconnected.add(ws)
    for ws in disconnected:
        user_connections[clean_uid].discard(ws)


@app.get("/health")
async def health_check():
    """Health check endpoint providing engine configuration and readiness info."""
    agent_health = await OllamaAgent(host=OLLAMA_HOST, model=OLLAMA_MODEL).check_health()
    return {
        "status": "ok",
        "app": "NodeVox",
        "data_isolation": "per-user",
        "active_users": len(user_connections),
        "total_user_profiles": len(user_canvas_states),
        "config": {
            "whisper_model": WHISPER_MODEL,
            "whisper_compute_type": WHISPER_COMPUTE_TYPE,
            "ollama_host": OLLAMA_HOST,
            "ollama_model": OLLAMA_MODEL,
            "vad_silence_threshold_sec": VAD_SILENCE_THRESHOLD_SEC,
            "kokoro_voice": KOKORO_VOICE,
        },
        "ollama": agent_health,
    }


@app.get("/api/diagram")
async def get_diagram_endpoint(
    canvas_id: Optional[str] = None,
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(None, alias="X-User-Id")
):
    """Returns current live diagram state scoped strictly to the requesting user."""
    uid = user_id or x_user_id
    diagram, clean_uid, clean_cid = get_or_create_user_canvas(uid, canvas_id)
    return {
        "status": "ok",
        "user_id": clean_uid,
        "canvas_id": clean_cid,
        "diagram": diagram.to_dict(),
    }


@app.get("/api/canvases")
async def get_canvases_endpoint(
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(None, alias="X-User-Id")
):
    """Returns list of active canvas IDs strictly belonging to the requesting user."""
    uid = str(user_id or x_user_id or "guest_default").strip() or "guest_default"
    user_canvases = list(user_canvas_states.get(uid, {}).keys())
    active_cid = user_active_canvas.get(uid, user_canvases[0] if user_canvases else "default")
    return {
        "status": "ok",
        "user_id": uid,
        "active_canvas_id": active_cid,
        "canvases": user_canvases,
    }


@app.post("/api/canvas")
async def sync_canvas_endpoint(
    req: CanvasSyncRequest,
    x_user_id: Optional[str] = Header(None, alias="X-User-Id")
):
    """Switches or updates an active canvas over HTTP for the specified user."""
    uid = req.user_id or x_user_id
    diagram, clean_uid, clean_cid = get_or_create_user_canvas(uid, req.canvas_id)
    if req.nodes is not None or req.edges is not None:
        diagram.load_from_dict({"nodes": req.nodes or [], "edges": req.edges or []})
    await broadcast_diagram_to_user(clean_uid, diagram.to_dict(), canvas_id=clean_cid)
    return {
        "status": "ok",
        "user_id": clean_uid,
        "canvas_id": clean_cid,
        "diagram": diagram.to_dict(),
    }


@app.post("/api/reset")
async def reset_diagram_endpoint(
    canvas_id: Optional[str] = None,
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(None, alias="X-User-Id")
):
    """Resets the live diagram state for the specified user's canvas and notifies their clients."""
    uid = user_id or x_user_id
    diagram, clean_uid, clean_cid = get_or_create_user_canvas(uid, canvas_id)
    diagram.reset_diagram()
    await broadcast_diagram_to_user(clean_uid, diagram.to_dict(), canvas_id=clean_cid)
    return {
        "status": "ok",
        "user_id": clean_uid,
        "canvas_id": clean_cid,
        "message": f"Diagram for canvas '{clean_cid}' (user '{clean_uid}') reset successfully.",
        "diagram": diagram.to_dict(),
    }


@app.post("/api/prompt")
async def prompt_endpoint(
    req: PromptRequest,
    x_user_id: Optional[str] = Header(None, alias="X-User-Id")
):
    """
    HTTP companion endpoint for submitting prompt text.
    Mutates live diagram state for user_id, broadcasts updates to that user, and returns reply.
    """
    uid = req.user_id or x_user_id
    diagram, clean_uid, clean_cid = get_or_create_user_canvas(uid, req.canvas_id)

    input_mode = (req.input_mode or "text").strip().lower()
    user_text = (req.text or req.prompt or "").strip()
    if not user_text:
        return {
            "status": "error",
            "message": "Empty prompt provided.",
            "reply": "Please provide an architecture prompt or update.",
            "user_id": clean_uid,
            "canvas_id": clean_cid,
            "diagram": diagram.to_dict(),
            "audio": None,
            "input_mode": input_mode,
            "auto_play": False,
        }

    agent = OllamaAgent(host=OLLAMA_HOST, model=OLLAMA_MODEL)
    try:
        def sync_diagram_callback() -> None:
            asyncio.create_task(broadcast_diagram_to_user(clean_uid, diagram.to_dict(), canvas_id=clean_cid))

        agent_reply = await agent.chat(
            user_text=user_text,
            diagram=diagram,
            on_diagram_change=sync_diagram_callback,
        )
    except Exception as err:
        import traceback
        logger.error("HTTP prompt processing error: %s\n%s", err, traceback.format_exc())
        err_str = str(err).strip()
        if "connect" in err_str.lower() or "10013" in err_str:
            hint = f"Cannot reach Ollama at {OLLAMA_HOST}. Please verify 'ollama serve' is running."
        elif "timeout" in err_str.lower():
            hint = f"Ollama timed out while waiting for model '{OLLAMA_MODEL}'."
        elif "404" in err_str or "not found" in err_str.lower():
            hint = f"Model '{OLLAMA_MODEL}' was not found in Ollama. Run: ollama pull {OLLAMA_MODEL}"
        elif "memory" in err_str.lower() or "cuda" in err_str.lower() or "vram" in err_str.lower():
            hint = f"Ollama GPU/VRAM memory exhausted for '{OLLAMA_MODEL}'."
        elif err_str:
            hint = err_str[:120]
        else:
            hint = f"Language model '{OLLAMA_MODEL}' returned an invalid response."
        agent_reply = f"I had trouble processing that request with the local language model: {hint}"

    await broadcast_diagram_to_user(clean_uid, diagram.to_dict(), canvas_id=clean_cid)
    logger.info(
        "HTTP prompt processed for [user: %s, canvas: %s]. Resulting graph: %d nodes, %d edges",
        clean_uid, clean_cid, len(diagram.nodes), len(diagram.edges)
    )

    b64_audio = None
    if input_mode == "voice":
        try:
            try:
                asyncio.get_running_loop()
                wav_bytes = await asyncio.to_thread(shared_tts.synthesize_wav, agent_reply)
            except RuntimeError:
                wav_bytes = shared_tts.synthesize_wav(agent_reply)
            if wav_bytes:
                b64_audio = base64.b64encode(wav_bytes).decode("ascii")
            else:
                logger.warning("Kokoro TTS returned no audio bytes for HTTP voice prompt: '%s'", agent_reply[:60])
        except Exception as err:
            import traceback
            logger.error("Kokoro TTS generation error for HTTP voice prompt: %s\n%s", err, traceback.format_exc())

    return {
        "status": "ok",
        "user_id": clean_uid,
        "canvas_id": clean_cid,
        "reply": agent_reply,
        "diagram": diagram.to_dict(),
        "audio": b64_audio,
        "input_mode": input_mode,
        "auto_play": (input_mode == "voice" and b64_audio is not None),
    }


class TTSRequest(BaseModel):
    text: str
    voice: Optional[str] = None


@app.post("/api/tts")
async def tts_endpoint(req: TTSRequest):
    """Synthesizes text to 24kHz WAV audio on demand."""
    clean_text = (req.text or "").strip()
    if not clean_text:
        return {"status": "error", "message": "Text cannot be empty.", "audio": None}
    try:
        try:
            asyncio.get_running_loop()
            wav_bytes = await asyncio.to_thread(shared_tts.synthesize_wav, clean_text)
        except RuntimeError:
            wav_bytes = shared_tts.synthesize_wav(clean_text)
        if wav_bytes:
            b64_audio = base64.b64encode(wav_bytes).decode("ascii")
            return {
                "status": "ok",
                "audio": b64_audio,
                "format": "wav",
                "sample_rate": 24000,
                "bytes": len(wav_bytes),
            }
        return {"status": "error", "message": "TTS synthesis returned no audio.", "audio": None}
    except Exception as err:
        import traceback
        logger.error("TTS endpoint synthesis error: %s\n%s", err, traceback.format_exc())
        return {"status": "error", "message": str(err), "audio": None}


@app.websocket("/ws/voice")
async def websocket_voice_endpoint(websocket: WebSocket, user_id: Optional[str] = None):
    """
    WebSocket endpoint handling real-time audio and diagram interaction with per-user isolation.
    Accepts:
      - Binary messages: Raw 16kHz mono 16-bit PCM audio chunks
      - Text/JSON messages: Control commands (e.g., {"type": "text", "text": "...", "user_id": "...", "canvas_id": "..."})
    Sends:
      - JSON events: status, transcript, diagram_update, agent_reply, audio
    """
    await websocket.accept()

    query_user_id = websocket.query_params.get("user_id")
    session_user_id = str(user_id or query_user_id or "guest_default").strip()
    if not session_user_id:
        session_user_id = "guest_default"

    register_user_ws(session_user_id, websocket)
    logger.info("WebSocket connected for user '%s'. Total clients for user: %d", session_user_id, len(user_connections.get(session_user_id, set())))

    # Per-session voice & agent state
    vad = VADBuffer(silence_threshold_sec=VAD_SILENCE_THRESHOLD_SEC)
    agent = OllamaAgent(host=OLLAMA_HOST, model=OLLAMA_MODEL)
    is_mic_active = False
    last_partial_time = 0.0
    is_transcribing_partial = False

    async def run_partial_transcription(snapshot: np.ndarray) -> None:
        nonlocal is_transcribing_partial
        is_transcribing_partial = True
        try:
            partial_text = await asyncio.to_thread(shared_stt.transcribe, snapshot, 1)
            clean_partial = partial_text.strip() if partial_text else ""
            if clean_partial and is_mic_active:
                await websocket.send_text(
                    json.dumps({
                        "type": "partial_transcript",
                        "text": clean_partial,
                    })
                )
        except Exception as e:
            logger.debug("Partial transcription error: %s", e)
        finally:
            is_transcribing_partial = False

    # Audio ingestion stats for periodic 1-second interval logging
    last_stream_log = time.time()
    chunk_bytes_received = 0
    chunk_count = 0
    sum_sq_energy = 0.0
    sample_count = 0

    session_canvas_id = get_user_active_canvas(session_user_id)
    curr_diag, _, session_canvas_id = get_or_create_user_canvas(session_user_id, session_canvas_id)

    # Send initial clean diagram state to client
    await websocket.send_text(
        json.dumps({
            "type": "diagram_update",
            "user_id": session_user_id,
            "canvas_id": session_canvas_id,
            "diagram": curr_diag.to_dict(),
        })
    )
    await websocket.send_text(
        json.dumps({
            "type": "status",
            "state": "idle",
        })
    )

    async def broadcast_diagram() -> None:
        """Pushes latest diagram state over WebSocket to clients of this specific user."""
        c_diag, _, _ = get_or_create_user_canvas(session_user_id, session_canvas_id)
        await broadcast_diagram_to_user(
            user_id=session_user_id,
            diagram_dict=c_diag.to_dict(),
            canvas_id=session_canvas_id
        )

    async def process_utterance(text: str, input_mode: str = "voice") -> None:
        """Processes transcribed (voice) or typed (text) utterance through Ollama and Kokoro TTS."""
        clean_text = text.strip()
        if not clean_text:
            target_state = "listening" if is_mic_active else "idle"
            await websocket.send_text(json.dumps({"type": "status", "state": target_state, "status": target_state}))
            return

        has_spoken_audio = False
        try:
            # 1. Update status to thinking
            await websocket.send_text(
                json.dumps({
                    "type": "status",
                    "state": "thinking",
                    "status": "thinking",
                })
            )

            # Get user diagram state
            c_diag, _, _ = get_or_create_user_canvas(session_user_id, session_canvas_id)
            user_isolated_diagram = DiagramState()
            user_isolated_diagram.load_from_dict(c_diag.to_dict())

            def sync_diagram_callback() -> None:
                # Called synchronously inside agent tool execution; update user diagram & broadcast
                c_diag.load_from_dict(user_isolated_diagram.to_dict())
                asyncio.create_task(broadcast_diagram())

            # 2. Call Ollama agent with tool calling on user diagram
            try:
                agent_reply = await agent.chat(
                    user_text=clean_text,
                    diagram=user_isolated_diagram,
                    on_diagram_change=sync_diagram_callback,
                )
                c_diag.load_from_dict(user_isolated_diagram.to_dict())
            except Exception as err:
                import traceback
                logger.error("Error during agent chat for user %s: %s\n%s", session_user_id, err, traceback.format_exc())
                err_str = str(err).strip()
                if "connect" in err_str.lower() or "10013" in err_str:
                    hint = f"Cannot reach Ollama at {OLLAMA_HOST}. Please verify 'ollama serve' is running."
                elif "timeout" in err_str.lower():
                    hint = f"Ollama timed out while waiting for model '{OLLAMA_MODEL}'."
                elif "404" in err_str or "not found" in err_str.lower():
                    hint = f"Model '{OLLAMA_MODEL}' was not found in Ollama. Run: ollama pull {OLLAMA_MODEL}"
                elif "memory" in err_str.lower() or "cuda" in err_str.lower() or "vram" in err_str.lower():
                    hint = f"Ollama GPU/VRAM memory exhausted for '{OLLAMA_MODEL}'."
                elif err_str:
                    hint = err_str[:120]
                else:
                    hint = f"Language model '{OLLAMA_MODEL}' returned an invalid response."
                agent_reply = f"I had trouble processing that request with the local language model: {hint}"

            # Ensure final diagram state is synced and broadcast to user
            c_diag.load_from_dict(user_isolated_diagram.to_dict())
            await broadcast_diagram()

            logger.info(
                "Utterance turn processed for [user: %s, canvas: %s, mode: %s]. Resulting graph: %d nodes, %d edges",
                session_user_id, session_canvas_id, input_mode, len(c_diag.nodes), len(c_diag.edges)
            )

            # 3. Send text reply with explicit input_mode indicator and fresh diagram payload
            await websocket.send_text(
                json.dumps({
                    "type": "agent_reply",
                    "user_id": session_user_id,
                    "canvas_id": session_canvas_id,
                    "text": agent_reply,
                    "input_mode": input_mode,
                    "diagram": c_diag.to_dict(),
                })
            )

            # 4. Modality-Matched Audio Generation:
            if input_mode == "voice":
                try:
                    clean_for_speech = agent_reply.replace("`", "").replace("*", "").replace("#", "").strip()
                    logger.info("Synthesizing voice reply for user %s: '%s'", session_user_id, clean_for_speech[:75])
                    try:
                        asyncio.get_running_loop()
                        wav_bytes = await asyncio.to_thread(shared_tts.synthesize_wav, clean_for_speech)
                    except RuntimeError:
                        wav_bytes = shared_tts.synthesize_wav(clean_for_speech)
                    if wav_bytes:
                        b64_audio = base64.b64encode(wav_bytes).decode("ascii")
                        logger.info("Delivering voice turn TTS audio (%d bytes WAV) over WebSocket to user %s", len(wav_bytes), session_user_id)
                        await websocket.send_text(
                            json.dumps({
                                "type": "status",
                                "state": "speaking",
                                "status": "speaking",
                            })
                        )
                        await websocket.send_text(
                            json.dumps({
                                "type": "audio",
                                "data": b64_audio,
                                "format": "wav",
                                "sample_rate": 24000,
                                "input_mode": "voice",
                            })
                        )
                        has_spoken_audio = True
                    else:
                        logger.warning("Kokoro TTS yielded no audio bytes for reply: '%s'. Frontend will fallback to speech synthesis if speaker enabled.", clean_for_speech[:60])
                except Exception as err:
                    import traceback
                    logger.error("Kokoro TTS generation error for voice turn: %s\n%s", err, traceback.format_exc())
            else:
                logger.info("Text turn completed for user %s prompt: '%s' (skipping auto-play TTS)", session_user_id, clean_text[:40])

        except Exception as unhandled_err:
            logger.error("Unhandled error processing utterance for user %s: %s", session_user_id, unhandled_err)
            try:
                await websocket.send_text(
                    json.dumps({
                        "type": "error",
                        "message": str(unhandled_err),
                    })
                )
            except Exception:
                pass
        finally:
            # If no audio is scheduled for playback, return to appropriate state
            try:
                if not has_spoken_audio:
                    target_state = "listening" if is_mic_active else "idle"
                    await websocket.send_text(
                        json.dumps({
                            "type": "status",
                            "state": target_state,
                            "status": target_state,
                        })
                    )
            except Exception:
                pass

    try:
        while True:
            message = await websocket.receive()
            if "bytes" in message and message["bytes"]:
                is_mic_active = True
                chunk = message["bytes"]
                chunk_bytes_received += len(chunk)
                chunk_count += 1

                # Calculate RMS energy of incoming PCM16 chunk for logging
                int16_chunk = np.frombuffer(chunk, dtype=np.int16)
                if len(int16_chunk) > 0:
                    float_samples = int16_chunk.astype(np.float32) / 32768.0
                    sum_sq_energy += float(np.sum(float_samples ** 2))
                    sample_count += len(float_samples)

                now = time.time()
                if now - last_stream_log >= 1.0:
                    rms = float(np.sqrt(sum_sq_energy / max(1, sample_count)))
                    logger.info(
                        "Audio stream stats [user %s]: %d bytes (%d chunks) in last %.1fs (RMS: %.4f)",
                        session_user_id, chunk_bytes_received, chunk_count, now - last_stream_log, rms
                    )
                    last_stream_log = now
                    chunk_bytes_received = 0
                    chunk_count = 0
                    sum_sq_energy = 0.0
                    sample_count = 0

                utterance_audio = vad.push_audio_chunk(chunk)

                # Periodic live streaming STT: incremental transcription while speech is ongoing
                now = time.time()
                if vad.is_speaking and (now - last_partial_time >= 0.8) and not is_transcribing_partial:
                    speech_snapshot = vad.get_speech_snapshot()
                    if speech_snapshot is not None:
                        last_partial_time = now
                        asyncio.create_task(run_partial_transcription(speech_snapshot))

                if utterance_audio is not None and len(utterance_audio) > 0:
                    logger.info(
                        "VAD detected utterance end for user %s: %d samples (%.2fs)",
                        session_user_id, len(utterance_audio), len(utterance_audio) / 16000
                    )
                    # Notify frontend that speech ended and transcription started
                    await websocket.send_text(
                        json.dumps({
                            "type": "status",
                            "state": "thinking",
                            "status": "thinking",
                        })
                    )

                    # Transcribe finalized utterance segment via faster-whisper
                    try:
                        transcribed_text = await asyncio.to_thread(
                            shared_stt.transcribe, utterance_audio, 3
                        )
                    except Exception as err:
                        logger.error("STT transcription error: %s", err)
                        transcribed_text = ""

                    logger.info("Final STT transcript for user %s: '%s'", session_user_id, transcribed_text)
                    clean_transcribed = transcribed_text.strip() if transcribed_text else ""

                    if clean_transcribed:
                        await websocket.send_text(
                            json.dumps({
                                "type": "transcript",
                                "text": clean_transcribed,
                                "is_final": True,
                            })
                        )
                        await process_utterance(clean_transcribed, input_mode="voice")
                    else:
                        logger.info(
                            "faster-whisper returned empty transcript (duration: %.2fs) for user %s.",
                            len(utterance_audio) / 16000, session_user_id
                        )
                        target_state = "listening" if is_mic_active else "idle"
                        await websocket.send_text(
                            json.dumps({
                                "type": "status",
                                "state": target_state,
                                "status": target_state,
                            })
                        )

            elif "text" in message and message["text"]:
                raw_text = message["text"].strip()
                if not raw_text:
                    continue

                try:
                    payload = json.loads(raw_text)
                except json.JSONDecodeError:
                    payload = {"type": "text", "text": raw_text}

                if not isinstance(payload, dict):
                    payload = {"type": "text", "text": str(payload)}

                msg_type = payload.get("type", "")

                if msg_type == "ping":
                    await websocket.send_text(json.dumps({"type": "pong"}))
                elif msg_type == "set_user":
                    new_uid = str(payload.get("user_id") or "guest_default").strip()
                    if new_uid and new_uid != session_user_id:
                        logger.info("Client switching user from '%s' to '%s'", session_user_id, new_uid)
                        unregister_user_ws(session_user_id, websocket)
                        session_user_id = new_uid
                        register_user_ws(session_user_id, websocket)
                        session_canvas_id = get_user_active_canvas(session_user_id)
                        curr_diag, _, session_canvas_id = get_or_create_user_canvas(session_user_id, session_canvas_id)
                        vad.reset()
                        agent.reset()
                        await websocket.send_text(
                            json.dumps({
                                "type": "diagram_update",
                                "user_id": session_user_id,
                                "canvas_id": session_canvas_id,
                                "diagram": curr_diag.to_dict(),
                            })
                        )
                        await websocket.send_text(
                            json.dumps({
                                "type": "status",
                                "state": "idle",
                                "message": f"Switched session to user '{session_user_id}'.",
                            })
                        )
                elif msg_type == "set_canvas":
                    # Update active canvas for current user
                    target_canvas_id = str(payload.get("canvas_id") or "default").strip()
                    req_uid = str(payload.get("user_id") or session_user_id).strip()
                    if req_uid and req_uid != session_user_id:
                        unregister_user_ws(session_user_id, websocket)
                        session_user_id = req_uid
                        register_user_ws(session_user_id, websocket)

                    logger.info("Client [user '%s'] switched active canvas to '%s'", session_user_id, target_canvas_id)
                    session_canvas_id = target_canvas_id
                    set_user_active_canvas(session_user_id, target_canvas_id)
                    canvas_diag, _, _ = get_or_create_user_canvas(session_user_id, target_canvas_id)
                    if "nodes" in payload or "edges" in payload:
                        canvas_diag.load_from_dict(payload)
                    vad.reset()
                    await websocket.send_text(
                        json.dumps({
                            "type": "diagram_update",
                            "user_id": session_user_id,
                            "canvas_id": target_canvas_id,
                            "diagram": canvas_diag.to_dict(),
                        })
                    )
                elif msg_type == "reset":
                    c_diag, _, _ = get_or_create_user_canvas(session_user_id, session_canvas_id)
                    c_diag.reset_diagram()
                    vad.reset()
                    agent.reset()
                    await broadcast_diagram()
                    await websocket.send_text(
                        json.dumps({
                            "type": "status",
                            "state": "idle",
                            "user_id": session_user_id,
                            "message": f"Diagram for canvas '{session_canvas_id}' of user '{session_user_id}' reset successfully.",
                        })
                    )
                elif msg_type == "get_diagram":
                    await broadcast_diagram()
                elif msg_type == "start_mic":
                    logger.info("Client [user '%s'] started mic streaming.", session_user_id)
                    is_mic_active = True
                    vad.reset()
                    await websocket.send_text(
                        json.dumps({
                            "type": "status",
                            "state": "listening",
                            "status": "listening",
                        })
                    )
                elif msg_type in ("stop_mic", "flush_audio", "end_of_speech"):
                    logger.info("Client [user '%s'] requested stop_mic (%s). Flushing buffer...", session_user_id, msg_type)
                    is_mic_active = False
                    flushed_audio = vad.flush()
                    if flushed_audio is not None and len(flushed_audio) >= int(0.30 * 16000):
                        logger.info(
                            "Flushing %d audio samples (%.2fs) on %s for faster-whisper [user %s]",
                            len(flushed_audio), len(flushed_audio) / 16000, msg_type, session_user_id
                        )
                        await websocket.send_text(
                            json.dumps({
                                "type": "status",
                                "state": "thinking",
                                "status": "thinking",
                            })
                        )
                        try:
                            transcribed_text = await asyncio.to_thread(
                                shared_stt.transcribe, flushed_audio, 3
                            )
                        except Exception as err:
                            logger.error("STT transcription error on flush: %s", err)
                            transcribed_text = ""

                        logger.info("Flush STT transcript for user %s: '%s'", session_user_id, transcribed_text)
                        clean_transcribed = transcribed_text.strip() if transcribed_text else ""
                        if clean_transcribed:
                            await websocket.send_text(
                                json.dumps({
                                    "type": "transcript",
                                    "text": clean_transcribed,
                                    "is_final": True,
                                })
                            )
                            await process_utterance(clean_transcribed, input_mode="voice")
                        else:
                            await websocket.send_text(
                                json.dumps({
                                    "type": "agent_reply",
                                    "text": "No speech detected in the recording. Try speaking closer to the microphone.",
                                })
                            )
                            await websocket.send_text(
                                json.dumps({
                                    "type": "status",
                                    "state": "idle",
                                    "status": "ready",
                                })
                            )
                    else:
                        await websocket.send_text(
                            json.dumps({
                                "type": "status",
                                "state": "idle",
                                "status": "ready",
                            })
                        )
                elif msg_type in ("text", "text_query", "prompt"):
                    req_uid = payload.get("user_id")
                    if req_uid and str(req_uid).strip() != session_user_id:
                        unregister_user_ws(session_user_id, websocket)
                        session_user_id = str(req_uid).strip()
                        register_user_ws(session_user_id, websocket)

                    req_canvas_id = payload.get("canvas_id")
                    if req_canvas_id:
                        session_canvas_id = str(req_canvas_id).strip()
                        set_user_active_canvas(session_user_id, session_canvas_id)
                    user_text = payload.get("text") or payload.get("prompt") or ""
                    user_text = str(user_text).strip()
                    if user_text:
                        await process_utterance(user_text, input_mode="text")
                    else:
                        await websocket.send_text(
                            json.dumps({"type": "status", "state": "idle"})
                        )

    except WebSocketDisconnect:
        logger.info("Client disconnected from WebSocket (user '%s').", session_user_id)
    except Exception as e:
        logger.error("Unhandled error in WebSocket session for user '%s': %s", session_user_id, e)
    finally:
        unregister_user_ws(session_user_id, websocket)
        try:
            await websocket.close()
        except Exception:
            pass


# Paths for frontend static assets and setup downloads
backend_dir = os.path.dirname(os.path.abspath(__file__))
repo_root = os.path.dirname(backend_dir)
frontend_dist = os.path.join(repo_root, "frontend", "dist")
frontend_public_downloads = os.path.join(repo_root, "frontend", "public", "downloads")
dist_downloads = os.path.join(frontend_dist, "downloads")

# Mount downloads directory if present
if os.path.isdir(dist_downloads):
    app.mount("/downloads", StaticFiles(directory=dist_downloads), name="downloads")
elif os.path.isdir(frontend_public_downloads):
    app.mount("/downloads", StaticFiles(directory=frontend_public_downloads), name="downloads")

# Mount Vite dist assets if built
dist_assets = os.path.join(frontend_dist, "assets")
if os.path.isdir(dist_assets):
    app.mount("/assets", StaticFiles(directory=dist_assets), name="assets")


@app.get("/{full_path:path}")
async def serve_spa(full_path: str):
    """
    Serves built frontend static files and provides SPA routing fallback to index.html.
    Never intercepts backend API routes or WebSocket endpoints.
    """
    if os.path.isdir(frontend_dist):
        clean_path = full_path.lstrip("/")
        # 1. Direct file match inside frontend/dist (e.g. favicon.ico, vite.svg)
        candidate_file = os.path.join(frontend_dist, clean_path)
        if clean_path and os.path.isfile(candidate_file):
            return FileResponse(candidate_file)

        # 2. Check public downloads folder fallback
        if clean_path.startswith("downloads/"):
            rel_dl = clean_path[len("downloads/"):].lstrip("/")
            candidate_dl = os.path.join(frontend_public_downloads, rel_dl)
            if os.path.isfile(candidate_dl):
                return FileResponse(candidate_dl)

        # 3. Fallback to index.html for React Flow client-side SPA routing
        index_html = os.path.join(frontend_dist, "index.html")
        if os.path.isfile(index_html):
            return FileResponse(index_html)

    return {
        "status": "online",
        "service": "NodeVox Backend",
        "message": "FastAPI backend is running. Build frontend/dist with 'npm run build' to serve the SPA studio.",
        "docs_url": "/docs",
        "health_url": "/health",
    }


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    host = os.getenv("HOST", "127.0.0.1")
    logger.info("Starting NodeVox backend on %s:%d...", host, port)
    uvicorn.run("backend.main:app", host=host, port=port, reload=False)
