# NodeVox 🎙️📐
> **100% Free, Local-First Voice Thinking Partner and Live System Architecture Diagrammer.**  
> Zero paid cloud subscriptions. Zero external API keys. Runs entirely on your local machine.

---

## 🌟 Overview

**NodeVox** is a real-time conversational partner for software engineers and systems architects. As you speak aloud about distributed architectures, microservices, databases, queues, or workflows, NodeVox:
1. **Listens and transcribes** your voice locally in real time using **Silero VAD** and **faster-whisper**.
2. **Understands system intent** through a local **Ollama** Small Language Model (SLM) executing structured diagramming tools.
3. **Renders and layouts live architecture graphs** on an interactive canvas powered by **React Flow (`@xyflow/react`)** and **Dagre**.
4. **Replies verbally** in concise 1–2 sentence conversational turns using **Kokoro TTS** and **eSpeak-NG**.

---

## 🏛️ Architecture & Data Flow

```
[Browser Mic (Web Audio)]
          │ (16kHz mono 16-bit PCM chunks)
          ▼
[FastAPI Full-Duplex WebSocket: /ws/voice]
          │
          ├──► [Silero VAD / Adaptive Energy Fallback] (~1.2s silence pause detection)
          │
          ├──► [Faster-Whisper (distil-small.en, int8 CPU)]
          │        │
          │        ▼ (Transcribed speech)
          ├──► [Ollama Agent (qwen2.5:7b)]
          │        │ (Native Tool Calling)
          │        ├──► [DiagramState (In-Memory Graph State)]
          │        │        │
          │        │        ▼ (JSON graph diff)
          │        │    [React Flow + Dagre Auto-Layout (Frontend)]
          │        │
          │        ▼ (Concise spoken response)
          └──► [Kokoro TTS (af_heart, 24kHz)]
                   │ (Base64 WAV chunks)
                   ▼
       [Frontend Audio Playback Queue]
```

---

## 🚀 Key Features

* **Zero Cloud Costs**: Fully self-hosted stack running on CPU/local GPU. No OpenAI, Anthropic, or ElevenLabs keys needed.
* **Full-Duplex Audio & Controls**: Stream raw 16kHz audio or fallback to manual typing directly in the UI.
* **Smart Architectural Nodes**: Categorizes services into styled components with specialized icons:
  * 🌐 `client`
  * 🚪 `gateway` / `api`
  * ⚙️ `service`
  * 🗄️ `database`
  * ⚡ `cache`
  * 📬 `queue`
  * 🔒 `auth`
  * 📦 `storage`
  * ☁️ `cloud`
* **Automated Non-Overlapping Layout**: Uses **Dagre** to dynamically organize complex directed graphs from left to right (`LR`) without crossing wires.
* **Interactive Canvas**: Pan, zoom, drag nodes, inspect minimap, copy architecture JSON, or export diagram specifications.

---

## 📋 Prerequisites

Before running NodeVox, ensure the following are installed:

1. **Python 3.11 or 3.12**: [python.org](https://www.python.org/)
2. **Node.js 18+ & npm**: [nodejs.org](https://nodejs.org/)
3. **Ollama**: [ollama.com](https://ollama.com/)
   * Start the Ollama background daemon:
     ```bash
     ollama serve
     ```
   * In another terminal, pull the recommended tool-calling SLM:
     ```bash
     ollama pull qwen2.5:7b
     ```
4. **eSpeak-NG** *(required for Kokoro TTS phonemization)*:
   * **Windows**: Download and run the installer from the [espeak-ng releases](https://github.com/espeak-ng/espeak-ng/releases) (installed to `C:\Program Files\eSpeak NG\`).
   * **Ubuntu / Debian**:
     ```bash
     sudo apt-get update && sudo apt-get install -y espeak-ng libespeak-ng-dev
     ```
   * **macOS**:
     ```bash
     brew install espeak-ng
     ```

---

## 🛠️ Step-by-Step Local Setup

### 1. Clone Repository & Setup Environment

```bash
git clone https://github.com/prranavii/NodeVox.git
cd NodeVox
cp .env.example .env
```

---

### 2. Backend Setup (FastAPI & Voice Engine)

1. **Create and activate a virtual environment (Python 3.11 / 3.12)**:
   * *Windows (PowerShell)*:
     ```powershell
     python -m venv venv
     .\venv\Scripts\Activate.ps1
     ```
   * *Linux / macOS*:
     ```bash
     python3 -m venv venv
     source venv/bin/activate
     ```

2. **Install dependencies**:
   ```bash
   pip install -r backend/requirements.txt
   ```

3. **Verify backend setup & unit tests**:
   ```bash
   python backend/test_integration.py
   ```

4. **Start the FastAPI server**:
   ```bash
   uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
   ```
   * Health & Ollama diagnostics: `http://127.0.0.1:8000/health`
   * WebSocket endpoint: `ws://127.0.0.1:8000/ws/voice`

---

### 3. Frontend Setup (React & React Flow Canvas)

In a separate terminal window:

1. **Navigate to `frontend/`**:
   ```bash
   cd frontend
   ```

2. **Install packages**:
   ```bash
   npm install
   ```

3. **Start the development server**:
   ```bash
   npm run dev
   ```
   * Open your browser to `http://127.0.0.1:5173` (or `http://localhost:5173`).

---

## ⚙️ Environment Variables

Configuration defaults can be customized via `.env` or system environment variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | Backend bind address |
| `PORT` | `8000` | Backend HTTP/WebSocket port |
| `OLLAMA_HOST` | `http://localhost:11434` | Ollama API service host |
| `OLLAMA_MODEL` | `qwen2.5:7b` | Tool-calling SLM model tag |
| `WHISPER_MODEL` | `distil-small.en` | Faster-Whisper model size |
| `WHISPER_COMPUTE_TYPE` | `int8` | CPU/GPU quantization (`int8`, `float32`) |
| `VAD_SILENCE_THRESHOLD_SEC` | `1.2` | Seconds of silence to trigger turn processing |
| `KOKORO_VOICE` | `af_heart` | Kokoro TTS voice persona |
| `ESPEAK_LIBRARY_PATH` | *(auto-detected)* | Custom path to `libespeak-ng.dll` (Windows) |
| `VITE_WS_URL` | `ws://127.0.0.1:8000/ws/voice` | Frontend WebSocket target |

---

## 📡 WebSocket Protocol Specification (`/ws/voice`)

### Client ➔ Server
* **Binary Stream**: Raw 16kHz mono 16-bit signed PCM audio frames (4096-sample buffers).
* **JSON Controls**:
  ```json
  { "type": "ping" }
  { "type": "reset" }
  { "type": "get_diagram" }
  { "type": "text_query", "text": "Add an API Gateway connecting to User Service" }
  ```

### Server ➔ Client
* **Status Updates**:
  ```json
  { "type": "status", "state": "listening" | "thinking" | "speaking" }
  ```
* **Transcripts**:
  ```json
  { "type": "transcript", "text": "User speech...", "is_final": true }
  ```
* **Diagram Mutation**:
  ```json
  {
    "type": "diagram_update",
    "diagram": {
      "nodes": [{ "id": "auth_service", "data": { "label": "Auth Service", "category": "auth" } }],
      "edges": [{ "id": "client->auth", "source": "client", "target": "auth_service", "label": "JWT" }]
    }
  }
  ```
* **Spoken Agent Reply**:
  ```json
  { "type": "agent_reply", "text": "Added the Auth Service connected to Client." }
  ```
* **Synthesized Audio**:
  ```json
  { "type": "audio", "data": "<base64_encoded_24khz_wav>", "format": "wav" }
  ```

---

## 🧪 Manual Verification Checklist

- [ ] **Health Check**: Open `http://localhost:8000/health` and verify `"status": "ok"`.
- [ ] **WebSocket Handshake**: Frontend connects automatically and displays `● Connected` in green.
- [ ] **Voice / Text Command**: Click **Start Mic** or type into the bottom bar:
  > *"Create a Next.js client connecting to a FastAPI gateway, which talks to a Postgres database and Redis cache."*
- [ ] **Live Graph**: Diagram immediately displays 4 structured nodes with icons and arrows arranged cleanly by Dagre.
- [ ] **TTS Speech**: NodeVox replies aloud with a concise confirmation and transitions between *Thinking* ➔ *Speaking* ➔ *Listening*.
- [ ] **JSON Export**: Click **Export** or **Copy** to inspect the generated architecture definition.

---

## 📄 License

MIT License. Free to use, adapt, and run locally without restrictions.
