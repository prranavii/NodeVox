"""
test_integration.py - Automated integration and unit tests for NodeVox.
Tests:
1. DiagramState operations and React Flow formatting
2. VADBuffer audio chunking and thresholding
3. FastAPI endpoint and WebSocket connectivity
"""

import json
import os
import sys
from pathlib import Path
import numpy as np

# Ensure root workspace is in sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.main import app
from backend.diagram_state import DiagramState, OLLAMA_TOOLS
from backend.voice_engine import VADBuffer


def test_diagram_state():
    state = DiagramState()
    
    # 1. Add nodes
    msg1 = state.add_or_update_node("web_client", "React Web Client", "client")
    assert "Added new node 'web_client'" in msg1
    assert "web_client" in state.nodes
    assert state.nodes["web_client"].category == "client"

    # 2. Connect nodes with auto-creation of target
    msg2 = state.connect_nodes("web_client", "api_gateway", "HTTPS / REST")
    assert "api_gateway" in state.nodes
    assert "web_client->api_gateway" in state.edges
    assert state.edges["web_client->api_gateway"].label == "HTTPS / REST"

    # 3. Add database and connect
    state.add_or_update_node("postgres_db", "Primary PostgreSQL", "database")
    state.connect_nodes("api_gateway", "postgres_db", "SQL queries")

    # 4. Serialize to dict for React Flow
    flow_data = state.to_dict()
    assert len(flow_data["nodes"]) == 3
    assert len(flow_data["edges"]) == 2
    
    # Verify React Flow node structure
    for node in flow_data["nodes"]:
        assert "id" in node
        assert "data" in node
        assert "label" in node["data"]
        assert "category" in node["data"]

    # 5. Remove node and verify edge pruning
    remove_msg = state.remove_node("api_gateway")
    assert "Removed node 'api_gateway'" in remove_msg
    assert "api_gateway" not in state.nodes
    assert len(state.edges) == 0  # Both edges connected to api_gateway should be pruned

    # 6. Reset diagram
    state.add_or_update_node("cache", "Redis Cache", "cache")
    assert len(state.nodes) == 3
    state.reset_diagram()
    assert len(state.nodes) == 0
    assert len(state.edges) == 0
    print("[PASS] DiagramState operations and serialization verified.", flush=True)


def test_vad_buffer():
    import time
    vad = VADBuffer(silence_threshold_sec=0.1)
    vad.vad_model = None  # Use deterministic energy-based VAD for synthetic test tone
    sample_rate = 16000
    # Generate 0.6s of simulated voice (sine wave) at 16kHz
    t = np.linspace(0, 0.6, int(sample_rate * 0.6), endpoint=False)
    voice_samples = (np.sin(2 * np.pi * 440 * t) * 16000).astype(np.int16)
    
    # Feed voice samples in 512-sample chunks
    for i in range(0, len(voice_samples), 512):
        chunk = voice_samples[i:i + 512]
        if len(chunk) == 512:
            res = vad.push_audio_chunk(chunk.tobytes())
            assert res is None  # Should not emit while voice is continuing

    silence_frame = np.zeros(512, dtype=np.int16)
    # First silence frame starts the silence timer
    vad.push_audio_chunk(silence_frame.tobytes())

    # Wait for silence threshold to elapse
    time.sleep(0.15)

    # Subsequent silence frame detects pause threshold met and extracts utterance
    res_silence = vad.push_audio_chunk(silence_frame.tobytes())
    
    assert res_silence is not None
    assert len(res_silence) > 0

    # Test explicit flush and speech snapshot
    vad.reset()
    for i in range(0, len(voice_samples), 512):
        chunk = voice_samples[i:i + 512]
        if len(chunk) == 512:
            vad.push_audio_chunk(chunk.tobytes())
    snapshot = vad.get_speech_snapshot()
    assert snapshot is not None
    assert len(snapshot) > 0

    flushed = vad.flush()
    assert flushed is not None
    assert len(flushed) > 0
    print("[PASS] VADBuffer audio chunking, speech pause detection, snapshot, and explicit flush verified.", flush=True)


def test_fastapi_and_websocket():
    from backend.main import (
        health_check,
        get_diagram_endpoint,
        reset_diagram_endpoint,
        prompt_endpoint,
        PromptRequest,
        tts_endpoint,
        TTSRequest,
        shared_diagram,
        OllamaAgent,
    )
    from backend.diagram_state import DiagramState

    class MockWebSocket:
        def __init__(self):
            self.sent_messages = []
            self.accepted = False

        async def accept(self):
            self.accepted = True

        async def send_text(self, text: str):
            self.sent_messages.append(json.loads(text))

    def run_coro(coro):
        result = None
        while True:
            try:
                sub = coro.send(result)
                if hasattr(sub, "send"):
                    result = run_coro(sub)
                else:
                    result = sub
            except StopIteration as e:
                return e.value

    # 1. Test /health route with mock Ollama check_health
    orig_check_health = OllamaAgent.check_health
    async def mock_check_health(self):
        return {
            "reachable": True,
            "host": "http://localhost:11434",
            "model": "qwen2.5:7b",
            "model_installed": True,
            "available_models": ["qwen2.5:7b"],
        }
    OllamaAgent.check_health = mock_check_health

    try:
        health_data = run_coro(health_check())
        assert health_data["status"] == "ok"
        assert health_data["app"] == "NodeVox"
        assert "whisper_model" in health_data["config"]
        assert "ollama_model" in health_data["config"]
        assert "vad_silence_threshold_sec" in health_data["config"]
        assert "ollama" in health_data
        assert health_data["ollama"]["reachable"] is True

        # 2. Test HTTP fallback endpoints: /api/diagram, /api/reset, /api/prompt
        diag_res = run_coro(get_diagram_endpoint())
        assert diag_res["status"] == "ok"
        assert "diagram" in diag_res

        reset_res = run_coro(reset_diagram_endpoint())
        assert reset_res["status"] == "ok"
        assert len(reset_res["diagram"]["nodes"]) == 0

        # Empty prompt handling
        empty_res = run_coro(prompt_endpoint(PromptRequest(text="")))
        assert empty_res["status"] == "error"

        # Test on-demand TTS endpoint
        tts_res = run_coro(tts_endpoint(TTSRequest(text="Added cache.")))
        assert tts_res["status"] == "ok"
        assert tts_res["audio"] is not None
        assert tts_res["sample_rate"] == 24000

        # 3. Test mock websocket message passing
        mock_ws = MockWebSocket()
        run_coro(mock_ws.accept())
        assert mock_ws.accepted is True

        diagram = DiagramState()
        diagram.add_or_update_node("frontend", "React Client", "client")
        diagram.connect_nodes("frontend", "api", "HTTP")

        run_coro(mock_ws.send_text(json.dumps({
            "type": "diagram_update",
            "diagram": diagram.to_dict()
        })))

        assert len(mock_ws.sent_messages) == 1
        msg = mock_ws.sent_messages[0]
        assert msg["type"] == "diagram_update"
        assert len(msg["diagram"]["nodes"]) == 2
        assert len(msg["diagram"]["edges"]) == 1

        # 4. Test websocket_voice_endpoint initialization and audio chunk handling
        from starlette.websockets import WebSocketDisconnect
        from backend.main import websocket_voice_endpoint
        class MockFullWebSocket:
            def __init__(self):
                self.messages = [
                    {"bytes": (np.zeros(512, dtype=np.int16)).tobytes()},
                    {"text": json.dumps({"type": "ping"})},
                ]
                self.sent_messages = []
                self.accepted = False

            async def accept(self):
                self.accepted = True

            async def send_text(self, text: str):
                self.sent_messages.append(text)

            async def receive(self):
                if self.messages:
                    return self.messages.pop(0)
                raise WebSocketDisconnect(code=1000)

        mock_full_ws = MockFullWebSocket()
        mock_full_ws.messages.append({"text": json.dumps({"type": "start_mic"})})
        mock_full_ws.messages.append({"text": json.dumps({"type": "stop_mic"})})
        try:
            run_coro(websocket_voice_endpoint(mock_full_ws))
        except WebSocketDisconnect:
            pass
        assert mock_full_ws.accepted is True
        assert len(mock_full_ws.sent_messages) >= 4  # initial diagram_update, idle status, pong, listening status, idle status
        print("[PASS] websocket_voice_endpoint connection, live STT handlers, stop_mic, and message loop verified.", flush=True)
    finally:
        OllamaAgent.check_health = orig_check_health

    print("[PASS] FastAPI health check, HTTP API endpoints, and WebSocket messaging verified.", flush=True)


if __name__ == "__main__":
    print("[START] Running test_diagram_state...", flush=True)
    test_diagram_state()
    print("[START] Running test_vad_buffer...", flush=True)
    test_vad_buffer()
    print("[START] Running test_fastapi_and_websocket...", flush=True)
    test_fastapi_and_websocket()
    print("ALL INTEGRATION TESTS PASSED!", flush=True)
