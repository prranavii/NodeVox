# NodeVox Local Studio Setup Guide

NodeVox is a 100% free, offline-first voice architecture system design partner and live React Flow studio. It runs entirely on your local machine with zero external cloud dependencies.

---

## ⚡ Option 1: One-Click Windows Launchers (Recommended)

Download either launcher into your target directory:

- **PowerShell Launcher:** [`start-nodevox.ps1`](./start-nodevox.ps1)
  - Right-click and choose **Run with PowerShell**, or in terminal:
    ```powershell
    powershell -ExecutionPolicy Bypass -File .\start-nodevox.ps1
    ```
- **Command Batch Launcher:** [`start-nodevox.bat`](./start-nodevox.bat)
  - Double-click `start-nodevox.bat` to launch.

### What the Launcher Automates:
1. Clones the repository (`https://github.com/prranavii/NodeVox.git`) if not already present.
2. Checks for Python 3.10+ and Ollama.
3. Automatically runs `ollama pull qwen2.5:1.5b` for fast, offline architecture tool calling.
4. Creates a Python virtual environment (`.venv`) and installs `backend/requirements.txt`.
5. Installs `frontend/node_modules` via `npm install`.
6. Launches the FastAPI backend (`:8000`), the Vite Studio frontend (`:5173`), and opens your browser.

---

## 🛠️ Option 2: Manual CLI Setup (Cross-Platform)

### 1. Prerequisites
- **Git:** [Download Git](https://git-scm.com/downloads)
- **Python 3.10+:** [Download Python](https://www.python.org/downloads/)
- **Node.js 18+ (LTS):** [Download Node.js](https://nodejs.org/)
- **Ollama:** [Download Ollama](https://ollama.com/download)

### 2. Pull Recommended Tool-Calling SLM
In your terminal, pull the recommended model:
```bash
ollama pull qwen2.5:1.5b
```
*(Optionally you can also use `llama3.2:3b` or `qwen2.5:7b` by setting `OLLAMA_MODEL` in your environment).*

### 3. Clone Repository
```bash
git clone https://github.com/prranavii/NodeVox.git
cd NodeVox
```

### 4. Setup & Start Backend (FastAPI + Silero VAD + Faster-Whisper + Kokoro TTS)
```bash
# Create and activate virtual environment
python -m venv .venv

# On Windows:
.venv\Scripts\activate
# On macOS / Linux:
source .venv/bin/activate

# Install dependencies
pip install -r backend/requirements.txt

# Start backend server
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```
The backend will be available at `http://127.0.0.1:8000`.

### 5. Setup & Start Frontend Studio (React Flow + Vite)
In a new terminal window:
```bash
cd NodeVox/frontend
npm install
npm run dev
```
Open **`http://127.0.0.1:5173`** in your browser.

---

## 🌐 Production & Hosted Deployment

The FastAPI backend is equipped to serve the production-built frontend and downloadable assets:

```bash
# 1. Build the production React frontend
cd NodeVox/frontend
npm run build

# 2. Run FastAPI to serve both API and the visual Studio
cd ..
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```
When running behind a reverse proxy or deployed to a server, configure:
- `ALLOWED_ORIGINS`: Comma-separated list of allowed domains (e.g. `https://nodevox.example.com`) or `*`.
- `VITE_API_URL` & `VITE_WS_URL`: Configurable endpoints for separate frontend/backend hosts.
