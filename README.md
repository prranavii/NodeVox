# NodeVox

A local-first, voice-driven system architecture agent that turns natural language and spoken descriptions into live, auto-laid-out architecture diagrams. Runs on your own machine with no external LLM API keys or paid cloud subscriptions.

## Overview

NodeVox pairs a real-time voice pipeline with a local small language model (SLM) and an interactive diagramming canvas:

1. Captures speech in the browser and segments utterances with **Silero VAD** (with adaptive RMS energy fallback).
2. Transcribes audio locally on CPU using **faster-whisper** (`distil-small.en`, `int8`).
3. Interprets architectural intent through **Ollama** (`qwen2.5:1.5b` or `qwen2.5:7b`) using a 3-stage tool-calling and normalization pipeline.
4. Updates and lays out directed graphs live with **React Flow (`@xyflow/react`)** and **Dagre**.
5. Responds verbally on voice turns via **Kokoro TTS** (`af_heart`, 24 kHz WAV) and **eSpeak-NG**, while keeping typed turns quiet.

## Architecture

```text
Browser Mic (Web Audio API)
  |  16 kHz mono 16-bit PCM frames
  v
FastAPI WebSocket (/ws/voice)
  |-- Silero VAD / Adaptive RMS Fallback (0.9s - 1.2s silence threshold)
  |-- faster-whisper (distil-small.en, int8 CPU)
  |     |-- Partial transcripts (every 0.8s, beam_size=1)
  |     |-- Final transcript (beam_size=3)
  |-- Ollama Agent (/api/chat, qwen2.5:1.5b | qwen2.5:7b)
  |     |-- Native tool calling -> JSON/XML extraction -> Entity fallback
  |     |-- DiagramState (in-memory, per-user & per-canvas)
  |     |     |-- JSON diagram_update -> React Flow + Dagre (LR / TB)
  |-- Kokoro TTS (af_heart, 24 kHz WAV via eSpeak-NG) [voice turns only]
        |-- Base64 WAV -> Browser Audio Playback Queue
```

Typed commands sent as `text_query` JSON (or via `POST /api/prompt`) bypass VAD, STT, and automatic TTS synthesis.

## Key Features

- **Local AI Inference:** Uses Ollama locally with no OpenAI, Anthropic, or ElevenLabs keys required.
- **Voice and Text Modes:** Full-duplex 16 kHz PCM audio streaming with live partial transcripts, plus manual text input.
- **Resilient Tool Calling:** Executes 4 typed graph operations (`add_or_update_node`, `connect_nodes`, `remove_node`, `reset_diagram`) with parameter normalization, multi-step chaining, and fallback extraction.
- **11 Categorized Node Types:** `client`, `gateway`, `api`, `service`, `database`, `cache`, `queue`, `auth`, `worker`, `storage`, and `cloud`.
- **Automatic Graph Layout:** Uses Dagre to compute non-overlapping horizontal (`LR`) or vertical (`TB`) layouts.
- **Multi-Canvas and Profile Isolation:** Scopes state per `user_id` and `canvas_id` in backend memory and browser `localStorage`.
- **Interactive Canvas:** Pan, zoom, drag nodes, inspect the minimap, and copy or export architecture JSON.

## Project Structure

```text
NodeVox/
├── backend/
│   ├── main.py              # FastAPI HTTP & /ws/voice WebSocket server
│   ├── voice_engine.py      # VADBuffer, FasterWhisperSTT, OllamaAgent, KokoroTTS
│   ├── diagram_state.py     # Pydantic graph store & OLLAMA_TOOLS schemas
│   ├── requirements.txt     # Python dependencies
│   └── test_integration.py  # Unit & integration tests
├── frontend/
│   ├── src/App.tsx          # React Flow studio, audio capture & multi-canvas UI
│   ├── src/LandingPage.tsx  # Built-in overview page
│   ├── src/layout.ts        # Dagre auto-layout helper
│   ├── public/downloads/    # Standalone launcher copies
│   └── package.json         # Vite + React + @xyflow/react + dagre
├── docs-site/               # Standalone project showcase & local setup site
├── .env.example             # Environment variable template
├── start-nodevox.ps1        # Windows one-click PowerShell launcher
├── start-nodevox.bat        # Windows one-click batch launcher
└── render.yaml              # Render deployment blueprint
```

## Prerequisites

- **Python 3.11 or 3.12** — [python.org](https://www.python.org/downloads/)
- **Node.js 18+ and npm** — [nodejs.org](https://nodejs.org/)
- **Ollama** — [ollama.com](https://ollama.com/download)
- **eSpeak-NG** *(required for Kokoro TTS voice synthesis; optional for text-only workflows)*:
  - **Windows:** Install from [espeak-ng releases](https://github.com/espeak-ng/espeak-ng/releases) (default path: `C:\Program Files\eSpeak NG\`).
  - **Ubuntu / Debian:** `sudo apt-get update && sudo apt-get install -y espeak-ng libespeak-ng-dev`
  - **macOS:** `brew install espeak-ng`

## Local Setup

### Quick Start on Windows

After cloning, you can run either standalone launcher to automate virtual environment creation, `qwen2.5:1.5b` model download, dependency installation, and server startup:

```powershell
powershell -ExecutionPolicy Bypass -File .\start-nodevox.ps1
```

Or run `.\start-nodevox.bat`.

### Manual Setup (Cross-Platform)

#### 1. Clone the repository

```bash
git clone https://github.com/prranavii/NodeVox.git
cd NodeVox
```

Copy the environment template if you want to customize defaults:

```bash
# Linux / macOS
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

#### 2. Configure Ollama and pull a model

Start the Ollama daemon (if it is not already running as a background service):

```bash
ollama serve
```

In a separate terminal, pull a tool-calling model:

```bash
# Default used by backend/voice_engine.py and Windows launchers (fast, low RAM)
ollama pull qwen2.5:1.5b

# Higher-accuracy option configured in .env.example
ollama pull qwen2.5:7b
```

Make sure `OLLAMA_MODEL` matches the tag you pulled.

#### 3. Install and start the backend

From the repository root:

```bash
# Windows (PowerShell)
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt

# Linux / macOS
python3 -m venv venv
source venv/bin/activate
pip install -r backend/requirements.txt
```

Optionally run the integration tests:

```bash
python backend/test_integration.py
```

Start the FastAPI server:

```bash
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

- Health check: `http://127.0.0.1:8000/health`
- WebSocket endpoint: `ws://127.0.0.1:8000/ws/voice`

#### 4. Install and start the frontend

In a new terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser.

> **Note:** Initial setup requires internet access to install packages and download model weights (Ollama model, faster-whisper, Kokoro TTS, and Silero VAD via `torch.hub`). Once cached, core workflows operate locally.

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | Backend bind address |
| `PORT` | `8000` | Backend HTTP/WebSocket port |
| `OLLAMA_HOST` | `http://localhost:11434` | Local Ollama API endpoint (falls back to `OLLAMA_BASE_URL`) |
| `OLLAMA_MODEL` | `qwen2.5:1.5b` (code) / `qwen2.5:7b` (`.env.example`) | Ollama tool-calling model tag |
| `WHISPER_MODEL` | `distil-small.en` | faster-whisper model (`distil-small.en`, `small.en`, `base.en`, `tiny.en`) |
| `WHISPER_COMPUTE_TYPE` | `int8` | Quantization type (`int8`, `float32`, `float16` for GPU) |
| `VAD_SILENCE_THRESHOLD_SEC` | `0.9` (code) / `1.2` (`.env.example`) | Seconds of silence before ending a speech turn |
| `KOKORO_VOICE` | `af_heart` | Kokoro TTS voice (`af_heart`, `af_bella`, `af_nicole`, `am_adam`, `am_michael`) |
| `ESPEAK_LIBRARY_PATH` | *(auto-detected)* | Optional custom path to `libespeak-ng.dll` on Windows |
| `ALLOWED_ORIGINS` | `*` | Comma-separated CORS allowed origins |
| `VITE_API_URL` | `http://127.0.0.1:8000` | Optional frontend override for HTTP endpoints |
| `VITE_WS_URL` | `ws://127.0.0.1:8000/ws/voice` | Optional frontend override for the WebSocket URL |

## API and WebSocket Reference

### HTTP Endpoints

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service status, active config, and Ollama reachability check |
| `GET` | `/api/diagram` | Retrieve diagram state scoped to `user_id` and `canvas_id` |
| `GET` | `/api/canvases` | List active canvas IDs for the requesting user |
| `POST` | `/api/canvas` | Switch or sync a canvas's nodes and edges |
| `POST` | `/api/reset` | Reset the specified user's canvas |
| `POST` | `/api/prompt` | HTTP companion endpoint for text or voice prompts |
| `POST` | `/api/tts` | Synthesize text to 24 kHz WAV audio on demand |

### WebSocket Protocol (`/ws/voice?user_id=<id>`)

**Client to Server:**
- **Binary:** Raw 16 kHz mono 16-bit signed PCM audio frames.
- **JSON control messages:**

```json
{ "type": "ping" }
{ "type": "set_user", "user_id": "guest_abc" }
{ "type": "set_canvas", "canvas_id": "default" }
{ "type": "get_diagram" }
{ "type": "reset" }
{ "type": "start_mic" }
{ "type": "stop_mic" }
{ "type": "text_query", "text": "Add an API Gateway connecting to User Service" }
```

**Server to Client:**
- `status` (`idle` | `listening` | `thinking` | `speaking`)
- `partial_transcript` and `transcript` (`is_final: true`)
- `diagram_update` containing `{ nodes: [...], edges: [...] }`
- `agent_reply` containing the concise conversational response
- `audio` containing base64-encoded 24 kHz WAV bytes (`format: "wav"`, `sample_rate: 24000`)
- `pong` and `error`

## Verification Checklist

- [ ] `http://127.0.0.1:8000/health` returns `"status": "ok"` and `"ollama.reachable": true`.
- [ ] Frontend connects and displays the green `Connected` indicator.
- [ ] Submitting *"Create a Next.js client connecting to a FastAPI gateway, which talks to a Postgres database and Redis cache."* renders 4 categorized nodes arranged cleanly by Dagre.
- [ ] Voice input produces transcripts, updates the graph, and plays back a spoken reply (when eSpeak-NG is installed).
- [ ] Switching canvases isolates graphs and chat histories, and JSON export produces valid React Flow data.

## Documentation Website

The standalone project showcase and local setup portal lives in `docs-site/`:

```bash
cd docs-site
npm install
npm run dev
```

## Troubleshooting

- **Cannot reach Ollama:** Verify `ollama serve` is running and `OLLAMA_HOST` matches `http://localhost:11434`.
- **Model not found (HTTP 404):** Pull the exact model matching `OLLAMA_MODEL` (`ollama pull qwen2.5:1.5b` or `qwen2.5:7b`).
- **Missing Kokoro TTS audio:** Confirm eSpeak-NG is installed; on Windows, set `ESPEAK_LIBRARY_PATH` if installed to a non-default directory.
- **Microphone blocked or no speech detected:** Open the studio on `http://127.0.0.1:5173` (or `localhost`), grant browser mic permissions, and check backend RMS audio logs.

## License

MIT License.
