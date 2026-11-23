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
from typing import Optional
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Shared singletons for speech-to-text and text-to-speech to conserve memory
shared_stt = FasterWhisperSTT(model_size=WHISPER_MODEL, compute_type=WHISPER_COMPUTE_TYPE)
shared_tts = KokoroTTS(voice=KOKORO_VOICE)


@app.get("/health")
async def health_check():
    """Health check endpoint providing engine configuration and readiness info."""
    agent_health = await OllamaAgent(host=OLLAMA_HOST, model=OLLAMA_MODEL).check_health()
    return {
        "status": "ok",
        "app": "NodeVox",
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


@app.websocket("/ws/voice")
async def websocket_voice_endpoint(websocket: WebSocket):
    """
    WebSocket endpoint handling real-time audio and diagram interaction.
    Accepts:
      - Binary messages: Raw 16kHz mono 16-bit PCM audio chunks
      - Text/JSON messages: Control commands (e.g., {"type": "text_query", "text": "..."})
    Sends:
      - JSON events: status, transcript, diagram_update, agent_reply, audio
    """
    await websocket.accept()
    logger.info("WebSocket connection established with client.")

    # Per-session instances
    diagram = DiagramState()
    vad = VADBuffer(silence_threshold_sec=VAD_SILENCE_THRESHOLD_SEC)
    agent = OllamaAgent(host=OLLAMA_HOST, model=OLLAMA_MODEL)

    # Send initial clean diagram state to client
    await websocket.send_text(
        json.dumps({
            "type": "diagram_update",
            "diagram": diagram.to_dict(),
        })
    )
    await websocket.send_text(
        json.dumps({
            "type": "status",
            "state": "listening",
        })
    )

    async def broadcast_diagram() -> None:
        """Pushes latest diagram state over WebSocket to the frontend."""
        try:
            await websocket.send_text(
                json.dumps({
                    "type": "diagram_update",
                    "diagram": diagram.to_dict(),
                })
            )
        except Exception as err:
            logger.error("Failed to broadcast diagram update: %s", err)

    async def process_utterance(text: str) -> None:
        """Processes transcribed or typed text through Ollama and TTS."""
        clean_text = text.strip()
        if not clean_text:
            await websocket.send_text(json.dumps({"type": "status", "state": "listening"}))
            return

        has_spoken_audio = False
        try:
            # 1. Update status to thinking
            await websocket.send_text(
                json.dumps({
                    "type": "status",
                    "state": "thinking",
                })
            )

            def sync_diagram_callback() -> None:
                # Called synchronously inside agent tool execution; schedule async broadcast
                asyncio.create_task(broadcast_diagram())

            # 2. Call Ollama agent with tool calling
            try:
                agent_reply = await agent.chat(
                    user_text=clean_text,
                    diagram=diagram,
                    on_diagram_change=sync_diagram_callback,
                )
            except Exception as err:
                logger.error("Error during agent chat: %s", err)
                agent_reply = "I had trouble processing that request with the local language model."

            # Ensure final diagram state is synced
            await broadcast_diagram()

            # 3. Send spoken text reply to client
            await websocket.send_text(
                json.dumps({
                    "type": "agent_reply",
                    "text": agent_reply,
                })
            )

            # 4. Synthesize spoken reply with Kokoro TTS (in background thread)
            try:
                wav_bytes = await asyncio.to_thread(shared_tts.synthesize_wav, agent_reply)
                if wav_bytes:
                    b64_audio = base64.b64encode(wav_bytes).decode("ascii")
                    await websocket.send_text(
                        json.dumps({
                            "type": "status",
                            "state": "speaking",
                        })
                    )
                    await websocket.send_text(
                        json.dumps({
                            "type": "audio",
                            "data": b64_audio,
                            "format": "wav",
                        })
                    )
                    has_spoken_audio = True
            except Exception as err:
                logger.warning("TTS generation skipped: %s", err)

        except Exception as unhandled_err:
            logger.error("Unhandled error processing utterance: %s", unhandled_err)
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
            # If no audio is scheduled for playback, guarantee return to listening state
            try:
                if not has_spoken_audio:
                    await websocket.send_text(
                        json.dumps({
                            "type": "status",
                            "state": "listening",
                        })
                    )
            except Exception:
                pass

    try:
        while True:
            message = await websocket.receive()
            if "bytes" in message and message["bytes"]:
                chunk = message["bytes"]
                utterance_audio = vad.push_audio_chunk(chunk)

                if utterance_audio is not None and len(utterance_audio) > 0:
                    # Notify frontend that speech ended and transcription started
                    await websocket.send_text(
                        json.dumps({"type": "status", "state": "thinking"})
                    )

                    # Transcribe audio segment via faster-whisper in worker thread
                    try:
                        transcribed_text = await asyncio.to_thread(
                            shared_stt.transcribe, utterance_audio
                        )
                    except Exception as err:
                        logger.error("STT transcription error: %s", err)
                        transcribed_text = ""

                    if transcribed_text:
                        await websocket.send_text(
                            json.dumps({
                                "type": "transcript",
                                "text": transcribed_text,
                                "is_final": True,
                            })
                        )
                        await process_utterance(transcribed_text)
                    else:
                        await websocket.send_text(
                            json.dumps({"type": "status", "state": "listening"})
                        )

            elif "text" in message and message["text"]:
                try:
                    payload = json.loads(message["text"])
                    msg_type = payload.get("type", "")

                    if msg_type == "ping":
                        await websocket.send_text(json.dumps({"type": "pong"}))
                    elif msg_type == "reset":
                        diagram.reset_diagram()
                        vad.reset()
                        agent.reset()
                        await broadcast_diagram()
                        await websocket.send_text(
                            json.dumps({
                                "type": "status",
                                "state": "listening",
                                "message": "Diagram reset successfully.",
                            })
                        )
                    elif msg_type == "get_diagram":
                        await broadcast_diagram()
                    elif msg_type == "text_query":
                        user_text = payload.get("text", "")
                        await websocket.send_text(
                            json.dumps({
                                "type": "transcript",
                                "text": user_text,
                                "is_final": True,
                            })
                        )
                        await process_utterance(user_text)
                except json.JSONDecodeError:
                    logger.warning("Received invalid JSON message from client.")

    except WebSocketDisconnect:
        logger.info("Client disconnected from WebSocket.")
    except Exception as e:
        logger.error("Unhandled error in WebSocket session: %s", e)
        try:
            await websocket.close()
        except Exception:
            pass


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    host = os.getenv("HOST", "127.0.0.1")
    logger.info("Starting NodeVox backend on %s:%d...", host, port)
    uvicorn.run("backend.main:app", host=host, port=port, reload=False)
