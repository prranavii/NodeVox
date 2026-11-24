import React, { useState } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Zap,
  Mic,
  Volume2,
  Layers,
  Cpu,
  Database,
  Terminal,
  Download,
  ExternalLink,
  Copy,
  Check,
  Play,
  ArrowRight,
  Monitor,
  FolderGit2,
  FileCode,
  Lock,
  MessageSquare,
  Server,
  Cloud,
  Workflow,
  Radio,
  ChevronRight,
} from 'lucide-react';

interface LandingPageProps {
  onLaunchStudio: (initialPrompt?: string) => void;
  canvasesCount?: number;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchStudio,
  canvasesCount = 1,
}) => {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [activeOsTab, setActiveOsTab] = useState<'windows' | 'linux' | 'macos'>('windows');

  const samplePrompts = [
    {
      title: 'Fullstack Microservices Flow',
      query: 'Frontend UI and API Gateway connected to Backend Service and Database',
      desc: 'Creates a 4-tier microservice architecture with auto-layout',
      tags: ['Frontend', 'Gateway', 'Backend', 'Database'],
    },
    {
      title: 'High-Throughput Caching & Queue',
      query: 'Add Redis Cache and Kafka Message Queue after Backend Service',
      desc: 'Connects in-memory caching and event pub/sub streams',
      tags: ['Redis', 'Kafka', 'Streaming'],
    },
    {
      title: 'Authentication & Cloud Storage',
      query: 'Add Auth Service with OAuth and Cloud Object Storage for user uploads',
      desc: 'Attaches security and S3-compatible storage tiers',
      tags: ['Auth', 'OAuth', 'Storage'],
    },
  ];

  const handleCopyCode = (code: string, idx: number) => {
    navigator.clipboard.writeText(code);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleDownloadLauncherScript = (type: 'ps1' | 'bat') => {
    let scriptContent = '';
    let filename = '';

    if (type === 'ps1') {
      filename = 'start-nodevox.ps1';
      scriptContent = `# NodeVox One-Click Local Launcher (PowerShell)
# 100% Free, Local-First Voice System Architecture Partner

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "         NodeVox Local Launcher           " -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

# 1. Verify Python
$pyCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pyCmd) {
    Write-Host "[!] Python 3.11/3.12 was not found on PATH." -ForegroundColor Red
    Write-Host "Please install Python from https://www.python.org/downloads/ and check 'Add to PATH'." -ForegroundColor Yellow
    Pause
    Exit 1
}
Write-Host "[+] Python detected: $(& python --version)" -ForegroundColor Green

# 2. Check Ollama
$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollamaCmd) {
    Write-Host "[!] Ollama is not installed or not in PATH." -ForegroundColor Yellow
    Write-Host "Please download Ollama from https://ollama.com/download" -ForegroundColor Yellow
} else {
    Write-Host "[+] Ollama detected. Ensuring qwen2.5:1.5b is ready..." -ForegroundColor Green
    & ollama pull qwen2.5:1.5b
}

# 3. Install backend dependencies
Write-Host "[+] Installing/verifying backend Python dependencies..." -ForegroundColor Cyan
& python -m pip install -r backend/requirements.txt

# 4. Install frontend dependencies if needed
if (Test-Path "frontend\\package.json") {
    Write-Host "[+] Verifying frontend npm packages..." -ForegroundColor Cyan
    Push-Location frontend
    npm install
    Pop-Location
}

# 5. Start servers
Write-Host "==========================================" -ForegroundColor Green
Write-Host " Starting NodeVox Local Studio...         " -ForegroundColor Green
Write-Host " Backend:  http://127.0.0.1:8000          " -ForegroundColor Green
Write-Host " Frontend: http://127.0.0.1:5173          " -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green

Start-Process powershell -ArgumentList "-NoExit", "-Command", "python -m uvicorn backend.main:app --port 8000 --reload"
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd frontend; npm run dev"

Start-Sleep -Seconds 3
Start-Process "http://127.0.0.1:5173"
`;
    } else {
      filename = 'start-nodevox.bat';
      scriptContent = `@echo off
echo ==========================================
echo          NodeVox Local Launcher
echo ==========================================

python --version >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [!] Python was not found in PATH.
    echo Please install Python 3.11 or 3.12 from https://www.python.org/
    pause
    exit /b 1
)

echo [+] Python found.
echo [+] Pulling recommended SLM (qwen2.5:1.5b)...
ollama pull qwen2.5:1.5b

echo [+] Installing backend dependencies...
python -m pip install -r backend/requirements.txt

echo [+] Starting Backend Server on port 8000...
start cmd /k "python -m uvicorn backend.main:app --port 8000 --reload"

timeout /t 2 /nobreak >nul

echo [+] Starting Frontend Canvas on port 5173...
start cmd /k "cd frontend && npm install && npm run dev"

timeout /t 3 /nobreak >nul
start http://127.0.0.1:5173
`;
    }

    const blob = new Blob([scriptContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="landing-page-root">
      {/* Top Navbar */}
      <nav className="landing-navbar">
        <div className="landing-nav-container">
          <div className="landing-brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <div className="logo-badge">
              <Sparkles size={20} color="#ffffff" />
            </div>
            <span className="landing-brand-title">NodeVox</span>
            <span className="brand-tag">100% Local SLM</span>
          </div>

          <div className="landing-nav-links">
            <a href="#why-slm">Why Local SLM</a>
            <a href="#architecture">Architecture</a>
            <a href="#quickstart">Quick Start</a>
            <a href="#download">Download</a>
          </div>

          <div className="landing-nav-actions">
            <a
              href="https://github.com/prranavii/NodeVox"
              target="_blank"
              rel="noreferrer"
              className="landing-nav-gh-btn"
              title="View Source on GitHub"
            >
              <ExternalLink size={14} />
              <span>GitHub</span>
            </a>
            <button
              onClick={() => onLaunchStudio()}
              className="landing-nav-cta-btn"
              title="Launch the live architecture studio"
            >
              <Play size={14} fill="#ffffff" />
              <span>Launch Studio</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="landing-hero-section">
        <div className="landing-hero-glow" />
        <div className="landing-hero-container">
          <div className="landing-hero-badge">
            <ShieldCheck size={14} color="#38bdf8" />
            <span>100% Local • Zero Cloud APIs • Total Architecture Privacy</span>
          </div>

          <h1 className="landing-hero-headline">
            Voice-Driven System Architecture <br />
            <span className="landing-gradient-text">Powered by Local SLMs</span>
          </h1>

          <p className="landing-hero-subtext">
            Speak aloud or type your distributed systems, microservices, databases, and queues.
            NodeVox transcribes offline with <strong>faster-whisper</strong>, executes native diagram tools via
            local <strong>Ollama SLMs</strong> (<code className="landing-inline-code">qwen2.5:1.5b</code> / <code className="landing-inline-code">llama3.2:3b</code>),
            and mutates live <strong>React Flow + Dagre</strong> graphs in real time.
          </p>

          <div className="landing-hero-ctas">
            <button
              onClick={() => onLaunchStudio()}
              className="landing-primary-btn"
              title="Open the live diagramming workspace"
            >
              <Play size={16} fill="#ffffff" />
              <span>Open Canvas Studio</span>
              <ArrowRight size={16} />
            </button>

            <a href="#download" className="landing-secondary-btn" title="Jump to Download & Local Setup">
              <Download size={16} />
              <span>Download Local Bundle</span>
            </a>
          </div>

          {/* Quick Metrics Bar */}
          <div className="landing-metrics-bar">
            <div className="landing-metric-item">
              <div className="metric-val">$0</div>
              <div className="metric-lbl">Cloud API Keys</div>
            </div>
            <div className="metric-divider" />
            <div className="landing-metric-item">
              <div className="metric-val">~1.5 GB</div>
              <div className="metric-lbl">SLM VRAM Footprint</div>
            </div>
            <div className="metric-divider" />
            <div className="landing-metric-item">
              <div className="metric-val">24 kHz</div>
              <div className="metric-lbl">Kokoro TTS Output</div>
            </div>
            <div className="metric-divider" />
            <div className="landing-metric-item">
              <div className="metric-val">&lt; 300 ms</div>
              <div className="metric-lbl">Silero VAD Turn Latency</div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Try-it Demo Section */}
      <section className="landing-demo-section">
        <div className="landing-section-container">
          <div className="landing-section-header">
            <div className="section-badge">
              <Sparkles size={13} color="#a855f7" />
              <span>Interactive Workflow</span>
            </div>
            <h2>See How Speech Mutates Architecture</h2>
            <p>
              Click any architecture prompt below to jump straight into the studio with that system design rendered on your live canvas:
            </p>
          </div>

          <div className="landing-prompt-cards">
            {samplePrompts.map((p, idx) => (
              <div
                key={idx}
                className="landing-prompt-card"
                onClick={() => onLaunchStudio(p.query)}
                title={`Launch Studio with: "${p.query}"`}
              >
                <div className="prompt-card-top">
                  <div className="prompt-card-icon">
                    <Workflow size={18} color="#38bdf8" />
                  </div>
                  <span className="prompt-card-title">{p.title}</span>
                </div>
                <p className="prompt-card-query">"{p.query}"</p>
                <p className="prompt-card-desc">{p.desc}</p>
                <div className="prompt-card-footer">
                  <div className="prompt-tags">
                    {p.tags.map((t, i) => (
                      <span key={i} className="prompt-tag">
                        {t}
                      </span>
                    ))}
                  </div>
                  <div className="prompt-try-link">
                    <span>Try in Studio</span>
                    <ChevronRight size={14} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Why Local SLM Feature Grid */}
      <section id="why-slm" className="landing-features-section">
        <div className="landing-section-container">
          <div className="landing-section-header">
            <div className="section-badge">
              <ShieldCheck size={13} color="#34d399" />
              <span>Privacy & Performance</span>
            </div>
            <h2>Why Build with Local Small Language Models?</h2>
            <p>
              Cloud LLMs leak internal network topologies and require ongoing token billing. NodeVox is architected from the ground up for sovereign, offline engineering.
            </p>
          </div>

          <div className="landing-feature-grid">
            <div className="landing-feature-card">
              <div className="feature-icon-wrapper" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                <Lock size={20} />
              </div>
              <h3>100% Air-Gapped Privacy</h3>
              <p>
                Your software architectures, security boundaries, and database topologies never leave your localhost. Zero telemetry, zero external model training, zero data leaks.
              </p>
            </div>

            <div className="landing-feature-card">
              <div className="feature-icon-wrapper" style={{ background: 'rgba(168, 85, 247, 0.15)', color: '#a855f7' }}>
                <Cpu size={20} />
              </div>
              <h3>Low-VRAM Tool Calling</h3>
              <p>
                Engineered for compact SLMs like <strong>Qwen 2.5 1.5B</strong> (~1GB VRAM) and <strong>Llama 3.2 3B</strong>. Fast deterministic tool execution without needing enterprise GPUs.
              </p>
            </div>

            <div className="landing-feature-card">
              <div className="feature-icon-wrapper" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399' }}>
                <Mic size={20} />
              </div>
              <h3>Sub-Second Faster-Whisper STT</h3>
              <p>
                Local 8-bit quantized <strong>faster-whisper</strong> paired with <strong>Silero VAD</strong> provides fast, offline streaming transcription that pauses and flushes naturally.
              </p>
            </div>

            <div className="landing-feature-card">
              <div className="feature-icon-wrapper" style={{ background: 'rgba(251, 191, 36, 0.15)', color: '#fbbf24' }}>
                <Volume2 size={20} />
              </div>
              <h3>High-Fidelity Kokoro Voice</h3>
              <p>
                Offline 24kHz text-to-speech engine speaks concise 1–2 sentence architecture confirmations with natural inflection, full barge-in interruption, and replay buttons.
              </p>
            </div>

            <div className="landing-feature-card">
              <div className="feature-icon-wrapper" style={{ background: 'rgba(244, 63, 94, 0.15)', color: '#f43f5e' }}>
                <Layers size={20} />
              </div>
              <h3>Self-Organizing Dagre Layouts</h3>
              <p>
                Directed graph algorithm automatically aligns multi-tier architectures (Client ➔ Gateway ➔ Services ➔ Databases) with zero wire crossing or node overlap.
              </p>
            </div>

            <div className="landing-feature-card">
              <div className="feature-icon-wrapper" style={{ background: 'rgba(129, 140, 248, 0.15)', color: '#818cf8' }}>
                <FolderGit2 size={20} />
              </div>
              <h3>Multi-Canvas Files Workspace</h3>
              <p>
                Manage multiple architecture files simultaneously with a left-docked files manager, inline renaming, persistent browser storage, and instant JSON exports.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture & Data Flow */}
      <section id="architecture" className="landing-arch-section">
        <div className="landing-section-container">
          <div className="landing-section-header">
            <div className="section-badge">
              <Workflow size={13} color="#38bdf8" />
              <span>Full-Duplex Pipeline</span>
            </div>
            <h2>End-to-End Local Architecture</h2>
            <p>
              How audio bytes and JSON controls flow through our high-performance Python FastAPI and Web Audio stack:
            </p>
          </div>

          <div className="landing-arch-diagram">
            <div className="arch-flow-box">
              <div className="arch-step">
                <div className="arch-step-badge">1. Capture</div>
                <div className="arch-step-icon">
                  <Mic size={22} color="#38bdf8" />
                </div>
                <h4>Browser Web Audio</h4>
                <p>Streams 16kHz mono PCM16 audio chunks over WebSocket <code className="landing-inline-code">/ws/voice</code></p>
              </div>

              <div className="arch-arrow">➔</div>

              <div className="arch-step">
                <div className="arch-step-badge">2. STT & VAD</div>
                <div className="arch-step-icon">
                  <Radio size={22} color="#34d399" />
                </div>
                <h4>Silero VAD + Whisper</h4>
                <p>Detects natural speech pauses and transcribes offline with <code className="landing-inline-code">faster-whisper</code></p>
              </div>

              <div className="arch-arrow">➔</div>

              <div className="arch-step">
                <div className="arch-step-badge">3. SLM Agent</div>
                <div className="arch-step-icon">
                  <Cpu size={22} color="#a855f7" />
                </div>
                <h4>Ollama Tool Calling</h4>
                <p>Executes diagram mutations (<code className="landing-inline-code">add_node</code>, <code className="landing-inline-code">connect</code>)</p>
              </div>

              <div className="arch-arrow">➔</div>

              <div className="arch-step">
                <div className="arch-step-badge">4. Canvas & TTS</div>
                <div className="arch-step-icon">
                  <Layers size={22} color="#fbbf24" />
                </div>
                <h4>React Flow + Kokoro</h4>
                <p>Broadcasts live Dagre layout graph updates and streams 24kHz speech audio</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Download & Local Setup Section */}
      <section id="download" className="landing-download-section">
        <div className="landing-section-container">
          <div className="landing-section-header">
            <div className="section-badge">
              <Download size={13} color="#38bdf8" />
              <span>Local Deployment</span>
            </div>
            <h2>Download & Local Setup</h2>
            <p>
              Run NodeVox 100% locally on Windows x64, Linux, or macOS with no external dependencies or cloud tokens.
            </p>
          </div>

          {/* Quick-Start Launchers (Windows) */}
          <div className="download-bundle-card">
            <div className="bundle-header">
              <div className="bundle-title-group">
                <div className="bundle-icon">
                  <Monitor size={24} color="#38bdf8" />
                </div>
                <div>
                  <h3>Windows Quick-Start Launcher (1-Click Script)</h3>
                  <p>Automatically checks Python, pulls <code className="landing-inline-code">qwen2.5:1.5b</code> in Ollama, and starts both servers.</p>
                </div>
              </div>
              <div className="bundle-buttons">
                <button
                  onClick={() => handleDownloadLauncherScript('ps1')}
                  className="download-script-btn"
                  title="Download PowerShell launcher script"
                >
                  <Download size={15} />
                  <span>Download start-nodevox.ps1</span>
                </button>
                <button
                  onClick={() => handleDownloadLauncherScript('bat')}
                  className="download-script-btn secondary"
                  title="Download Windows Command Batch script"
                >
                  <Download size={15} />
                  <span>Download start-nodevox.bat</span>
                </button>
              </div>
            </div>

            <div className="bundle-specs-grid">
              <div className="spec-item">
                <span className="spec-label">Operating System:</span>
                <span className="spec-val">Windows 10 / 11 (64-bit), Linux x64, macOS</span>
              </div>
              <div className="spec-item">
                <span className="spec-label">Recommended SLM:</span>
                <span className="spec-val">qwen2.5:1.5b (or llama3.2:3b / qwen2.5:7b)</span>
              </div>
              <div className="spec-item">
                <span className="spec-label">Local Speech Engine:</span>
                <span className="spec-val">faster-whisper (int8) + Kokoro TTS (24kHz)</span>
              </div>
              <div className="spec-item">
                <span className="spec-label">Hardware Footprint:</span>
                <span className="spec-val">CPU or GPU with &gt;= 4GB RAM</span>
              </div>
            </div>
          </div>

          {/* Manual Step-by-Step CLI Setup */}
          <div id="quickstart" className="landing-cli-setup-card">
            <div className="cli-tabs-header">
              <div className="cli-title">
                <Terminal size={18} color="#94a3b8" />
                <span>Manual Command-Line Installation</span>
              </div>
              <div className="cli-os-tabs">
                <button
                  className={`os-tab-btn ${activeOsTab === 'windows' ? 'active' : ''}`}
                  onClick={() => setActiveOsTab('windows')}
                >
                  Windows (PowerShell)
                </button>
                <button
                  className={`os-tab-btn ${activeOsTab === 'linux' ? 'active' : ''}`}
                  onClick={() => setActiveOsTab('linux')}
                >
                  Linux / macOS (Bash)
                </button>
              </div>
            </div>

            <div className="cli-content-body">
              {activeOsTab === 'windows' ? (
                <div className="cli-code-block">
                  <div className="cli-code-top">
                    <span className="cli-lang">PowerShell</span>
                    <button
                      className="cli-copy-btn"
                      onClick={() =>
                        handleCopyCode(
                          `# 1. Clone repository\ngit clone https://github.com/prranavii/NodeVox.git\ncd NodeVox\n\n# 2. Pull local SLM with Ollama\nollama pull qwen2.5:1.5b\n\n# 3. Install backend dependencies\npip install -r backend/requirements.txt\n\n# 4. Start backend server\npython -m uvicorn backend.main:app --reload --port 8000\n\n# 5. In another terminal, start frontend canvas\ncd frontend\nnpm install\nnpm run dev`,
                          1
                        )
                      }
                    >
                      {copiedIndex === 1 ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
                      <span>{copiedIndex === 1 ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre>
                    <code>{`# 1. Clone repository
git clone https://github.com/prranavii/NodeVox.git
cd NodeVox

# 2. Pull local SLM with Ollama
ollama pull qwen2.5:1.5b

# 3. Install backend dependencies
pip install -r backend/requirements.txt

# 4. Start backend server (Port 8000)
python -m uvicorn backend.main:app --reload --port 8000

# 5. In a second terminal, start frontend canvas (Port 5173)
cd frontend
npm install
npm run dev`}</code>
                  </pre>
                </div>
              ) : (
                <div className="cli-code-block">
                  <div className="cli-code-top">
                    <span className="cli-lang">Bash</span>
                    <button
                      className="cli-copy-btn"
                      onClick={() =>
                        handleCopyCode(
                          `# 1. Clone repository\ngit clone https://github.com/prranavii/NodeVox.git\ncd NodeVox\n\n# 2. Pull local SLM with Ollama\nollama pull qwen2.5:1.5b\n\n# 3. Install backend dependencies & eSpeak-NG\nsudo apt-get install -y espeak-ng\npip install -r backend/requirements.txt\n\n# 4. Start backend server\npython3 -m uvicorn backend.main:app --reload --port 8000\n\n# 5. In another terminal, start frontend\ncd frontend && npm install && npm run dev`,
                          2
                        )
                      }
                    >
                      {copiedIndex === 2 ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
                      <span>{copiedIndex === 2 ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre>
                    <code>{`# 1. Clone repository
git clone https://github.com/prranavii/NodeVox.git
cd NodeVox

# 2. Pull local SLM with Ollama
ollama pull qwen2.5:1.5b

# 3. Install backend dependencies & eSpeak-NG
sudo apt-get install -y espeak-ng
pip install -r backend/requirements.txt

# 4. Start backend server (Port 8000)
python3 -m uvicorn backend.main:app --reload --port 8000

# 5. In a second terminal, start frontend canvas (Port 5173)
cd frontend && npm install && npm run dev`}</code>
                  </pre>
                </div>
              )}
            </div>

            <div className="cli-card-footer">
              <a
                href="https://github.com/prranavii/NodeVox/releases"
                target="_blank"
                rel="noreferrer"
                className="releases-link-btn"
              >
                <Download size={14} />
                <span>View GitHub Releases (.zip archive)</span>
                <ExternalLink size={13} />
              </a>
              <a
                href="https://github.com/prranavii/NodeVox"
                target="_blank"
                rel="noreferrer"
                className="releases-link-btn secondary"
              >
                <FileCode size={14} />
                <span>GitHub Repository & Docs</span>
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="landing-footer-container">
          <div className="footer-brand">
            <div className="logo-badge">
              <Sparkles size={16} color="#ffffff" />
            </div>
            <span className="footer-title">NodeVox</span>
            <span className="footer-tag">Open Source & Local First</span>
          </div>

          <div className="footer-links">
            <a href="https://github.com/prranavii/NodeVox" target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href="https://github.com/prranavii/NodeVox/blob/main/README.md" target="_blank" rel="noreferrer">
              Documentation
            </a>
            <a href="https://github.com/prranavii/NodeVox/issues" target="_blank" rel="noreferrer">
              Issues
            </a>
          </div>

          <div className="footer-cta">
            <button onClick={() => onLaunchStudio()} className="footer-launch-btn">
              <span>Launch Studio Canvas</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
        <div className="footer-bottom-line">
          <span>NodeVox • Built with React Flow, Dagre, Ollama, faster-whisper, and Kokoro TTS.</span>
        </div>
      </footer>
    </div>
  );
};
