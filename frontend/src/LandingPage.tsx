import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Cpu,
  Mic,
  Volume2,
  Layers,
  Download,
  ExternalLink,
  Copy,
  Check,
  ArrowRight,
  ArrowDown,
  ChevronDown,
  ChevronRight,
  Terminal,
  Lock,
  Workflow,
  Radio,
  FileCode,
  Monitor,
  Server,
  Database,
  Boxes,
  KeyRound,
  Activity,
  HardDrive,
  Cloud,
  FileText,
} from 'lucide-react';

interface LandingPageProps {
  onLaunchStudio: (initialPrompt?: string) => void;
  canvasesCount?: number;
}

interface PreviewTierItem {
  node: { id: string; label: string; type: string; desc: string; icon: string };
  connectorToNext?: string;
}

interface PreviewScenario {
  id: string;
  title: string;
  prompt: string;
  assistantReply: string;
  tier1: PreviewTierItem[];
  branchLabel?: string;
  tier2?: PreviewTierItem[];
  metrics: { apiCost: string; privacy: string; slmVram: string; latency: string };
}

const PREVIEW_SCENARIOS: PreviewScenario[] = [
  {
    id: 'api-db-cache',
    title: 'API Gateway, Redis & Postgres',
    prompt: 'Connect API Gateway to Backend Service with Redis cache and PostgreSQL',
    assistantReply: 'Added API Gateway and Backend Service. Attached Redis Cache for fast lookups and PostgreSQL for persistent storage.',
    tier1: [
      { node: { id: 'client', label: 'Web Client', type: 'client', desc: 'React Web SPA', icon: 'client' }, connectorToNext: 'HTTPS' },
      { node: { id: 'gw', label: 'API Gateway', type: 'gateway', desc: 'Rate limiting & Routing', icon: 'gateway' }, connectorToNext: 'gRPC' },
      { node: { id: 'api', label: 'Backend API', type: 'service', desc: 'Business Logic Core', icon: 'service' } },
    ],
    branchLabel: 'Attached Caching & Persistence',
    tier2: [
      { node: { id: 'cache', label: 'Redis Cache', type: 'cache', desc: 'In-Memory Key/Value', icon: 'cache' }, connectorToNext: 'Connection Pool' },
      { node: { id: 'db', label: 'PostgreSQL', type: 'database', desc: 'Primary ACID Storage', icon: 'database' } },
    ],
    metrics: { apiCost: '$0', privacy: '100% Offline', slmVram: '1.4 GB', latency: '210 ms' },
  },
  {
    id: 'kafka-queue',
    title: 'Order Service & Kafka Queue',
    prompt: 'Add Kafka message queue between Order Service and Notification Worker',
    assistantReply: 'Configured Kafka event bus. Wired Order Service publisher to Notification Worker consumer with guaranteed delivery.',
    tier1: [
      { node: { id: 'order', label: 'Order Service', type: 'service', desc: 'Checkout & Cart Engine', icon: 'service' }, connectorToNext: 'Produce Event' },
      { node: { id: 'kafka', label: 'Kafka Queue', type: 'queue', desc: 'Distributed Event Log', icon: 'queue' }, connectorToNext: 'Consume' },
      { node: { id: 'worker', label: 'Notification Worker', type: 'service', desc: 'Async Email/SMS Dispatch', icon: 'service' } },
    ],
    branchLabel: 'Real-Time Streaming & Storage',
    tier2: [
      { node: { id: 'analytics', label: 'Analytics DB', type: 'database', desc: 'Clickstream & CDC Storage', icon: 'database' } },
    ],
    metrics: { apiCost: '$0', privacy: '100% Offline', slmVram: '1.5 GB', latency: '190 ms' },
  },
  {
    id: 'auth-storage',
    title: 'Auth & S3 Object Storage',
    prompt: 'Add Auth Service with JWT and Cloud Object Storage for user uploads',
    assistantReply: 'Added Auth Service with JWT validation and connected Cloud Object Storage for secure media uploads.',
    tier1: [
      { node: { id: 'client', label: 'Mobile App', type: 'client', desc: 'Native iOS/Android App', icon: 'client' }, connectorToNext: 'Bearer Token' },
      { node: { id: 'auth', label: 'Auth Service', type: 'auth', desc: 'OAuth2 / JWT Tokens', icon: 'auth' } },
    ],
    branchLabel: 'Media Pipeline & Object Store',
    tier2: [
      { node: { id: 'backend', label: 'Media Backend', type: 'service', desc: 'Transcoding & Metadata', icon: 'service' }, connectorToNext: 'Signed PUT' },
      { node: { id: 's3', label: 'Object Storage', type: 'storage', desc: 'S3-Compatible Bucket', icon: 'storage' } },
    ],
    metrics: { apiCost: '$0', privacy: '100% Offline', slmVram: '1.4 GB', latency: '180 ms' },
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onLaunchStudio }) => {
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);
  const [activeOsTab, setActiveOsTab] = useState<'windows' | 'linux' | 'macos'>('windows');
  const [activeScenarioId, setActiveScenarioId] = useState<string>('api-db-cache');
  const [heroPrompt, setHeroPrompt] = useState<string>('');
  const [isStackMenuOpen, setIsStackMenuOpen] = useState<boolean>(false);
  const stackMenuRef = useRef<HTMLDivElement | null>(null);

  const activeScenario = PREVIEW_SCENARIOS.find((s) => s.id === activeScenarioId) || PREVIEW_SCENARIOS[0];

  // Close popover when clicking outside
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      if (stackMenuRef.current && !stackMenuRef.current.contains(e.target as Node)) {
        setIsStackMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
    return () => document.removeEventListener('mousedown', handleDocumentClick);
  }, []);

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedCodeIdx(idx);
    setTimeout(() => setCopiedCodeIdx(null), 2000);
  };

  const handleHeroSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    onLaunchStudio(heroPrompt.trim() || undefined);
  };

  const handleDownloadLauncherScript = (type: 'ps1' | 'bat' = 'ps1') => {
    let scriptContent = '';
    let filename = '';

    if (type === 'ps1') {
      filename = 'start-nodevox.ps1';
      scriptContent = `# NodeVox One-Click Local Launcher (PowerShell)
# 100% Free, Local-First Voice System Architecture Partner

$ErrorActionPreference = "Stop"

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "         NodeVox Local Launcher           " -ForegroundColor Cyan
Write-Host " 100% Offline, Voice Architecture Studio  " -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

# 1. Resolve working directory & locate NodeVox codebase
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $scriptDir) { $scriptDir = (Get-Location).Path }
Set-Location $scriptDir

if ((-not (Test-Path "backend\\main.py")) -or (-not (Test-Path "frontend\\package.json"))) {
    if (Test-Path "NodeVox\\backend\\main.py") {
        Write-Host "[+] Found NodeVox subdirectory. Navigating..." -ForegroundColor Green
        Set-Location "NodeVox"
    } else {
        Write-Host "[*] NodeVox source files not found in current directory." -ForegroundColor Yellow
        Write-Host "[*] Automatically cloning NodeVox repository from GitHub..." -ForegroundColor Cyan
        
        $gitCmd = Get-Command git -ErrorAction SilentlyContinue
        if (-not $gitCmd) {
            Write-Host "[!] Git was not found in PATH." -ForegroundColor Red
            Write-Host "    Please install Git from https://git-scm.com/download/win or download the NodeVox repository ZIP manually." -ForegroundColor Yellow
            Pause
            Exit 1
        }
        
        & git clone https://github.com/prranavii/NodeVox.git
        if (-not (Test-Path "NodeVox\\backend\\main.py")) {
            Write-Host "[!] Failed to clone repository into '$scriptDir\\NodeVox'." -ForegroundColor Red
            Pause
            Exit 1
        }
        Set-Location "NodeVox"
    }
}

$repoRoot = (Get-Location).Path
Write-Host "[+] Working in repository root: $repoRoot" -ForegroundColor Green

# 2. Verify Python
$pyCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pyCmd) {
    $pyCmd = Get-Command py -ErrorAction SilentlyContinue
}
if (-not $pyCmd) {
    Write-Host "[!] Python 3.10+ was not found on PATH." -ForegroundColor Red
    Write-Host "    Please install Python from https://www.python.org/downloads/ and check 'Add python.exe to PATH'." -ForegroundColor Yellow
    Pause
    Exit 1
}
$pyExe = $pyCmd.Source
$pyVersion = & $pyExe --version 2>&1
Write-Host "[+] Python detected: $pyVersion" -ForegroundColor Green

# 3. Check Ollama & Recommended Tool-Calling SLM
$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollamaCmd) {
    Write-Host "[!] Ollama is not installed or not in PATH." -ForegroundColor Yellow
    Write-Host "    Download Ollama from https://ollama.com/download to run offline SLMs (qwen2.5:1.5b)." -ForegroundColor Yellow
    Write-Host "    NodeVox will still launch, but offline architecture synthesis requires Ollama." -ForegroundColor Yellow
} else {
    Write-Host "[+] Ollama detected. Ensuring qwen2.5:1.5b tool-calling SLM is ready..." -ForegroundColor Green
    & ollama pull qwen2.5:1.5b
}

# 4. Create / Activate Virtual Environment (.venv) & Install Backend Dependencies
$venvDir = Join-Path $repoRoot ".venv"
$venvPython = Join-Path $venvDir "Scripts\\python.exe"

if (-not (Test-Path $venvPython)) {
    Write-Host "[+] Creating Python virtual environment (.venv)..." -ForegroundColor Cyan
    & $pyExe -m venv .venv
}

if (Test-Path $venvPython) {
    $activePython = $venvPython
    Write-Host "[+] Using virtual environment: $venvDir" -ForegroundColor Green
} else {
    $activePython = $pyExe
}

Write-Host "[+] Installing/verifying backend Python dependencies..." -ForegroundColor Cyan
& $activePython -m pip install --upgrade pip --quiet
& $activePython -m pip install -r backend/requirements.txt

# 5. Verify Node.js & Frontend Dependencies
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$npmCmd = Get-Command npm -ErrorAction SilentlyContinue
if (-not $nodeCmd -or -not $npmCmd) {
    Write-Host "[!] Node.js and npm are required for the Vite frontend." -ForegroundColor Red
    Write-Host "    Please install Node.js LTS from https://nodejs.org/" -ForegroundColor Yellow
    Pause
    Exit 1
}

if (Test-Path "frontend\\package.json") {
    if (-not (Test-Path "frontend\\node_modules")) {
        Write-Host "[+] Installing frontend npm packages (node_modules missing)..." -ForegroundColor Cyan
        Push-Location frontend
        & npm install
        Pop-Location
    } else {
        Write-Host "[+] Frontend dependencies already installed." -ForegroundColor Green
    }
}

# 6. Launch Backend and Frontend Servers
Write-Host "==========================================" -ForegroundColor Green
Write-Host " Starting NodeVox Local Studio...         " -ForegroundColor Green
Write-Host " Backend API:   http://127.0.0.1:8000     " -ForegroundColor Green
Write-Host " Studio Canvas: http://127.0.0.1:5173     " -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green

$backendCmd = "Set-Location '$repoRoot'; & '$activePython' -m uvicorn backend.main:app --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd

Start-Sleep -Seconds 2

$frontendCmd = "Set-Location '$repoRoot\\frontend'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCmd

Start-Sleep -Seconds 3
Start-Process "http://127.0.0.1:5173"
`;
    } else {
      filename = 'start-nodevox.bat';
      scriptContent = `@echo off
setlocal enabledelayedexpansion

echo ==========================================
echo          NodeVox Local Launcher
echo  100%% Offline, Voice Architecture Studio
echo ==========================================

rem 1. Set working directory to script location
cd /d "%~dp0"

rem Check if repository exists in current folder, else clone from GitHub
if not exist "backend\\main.py" (
    if exist "NodeVox\\backend\\main.py" (
        echo [+] Found NodeVox folder. Navigating...
        cd /d "NodeVox"
    ) else (
        echo [*] NodeVox source files not found in current folder.
        echo [*] Automatically cloning NodeVox repository from GitHub...
        where git >nul 2>&1
        if %ERRORLEVEL% NEQ 0 (
            echo [!] Git was not found in PATH.
            echo     Please install Git from https://git-scm.com/download/win or download the NodeVox ZIP manually.
            pause
            exit /b 1
        )
        git clone https://github.com/prranavii/NodeVox.git
        if not exist "NodeVox\\backend\\main.py" (
            echo [!] Failed to clone NodeVox repository.
            pause
            exit /b 1
        )
        cd /d "NodeVox"
    )
)

set "REPO_ROOT=%CD%"
echo [+] Working in repository root: %REPO_ROOT%

rem 2. Verify Python
where python >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    set "PY_CMD=python"
) else (
    where py >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        set "PY_CMD=py"
    ) else (
        echo [!] Python 3.10+ was not found on PATH.
        echo     Please install Python from https://www.python.org/downloads/ and check 'Add python.exe to PATH'.
        pause
        exit /b 1
    )
)
echo [+] Python detected:
%PY_CMD% --version

rem 3. Check Ollama & Recommended Tool-Calling SLM
where ollama >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [!] Ollama is not installed or not in PATH.
    echo     Download Ollama from https://ollama.com/download to enable 100%% offline tool-calling SLMs.
    echo     NodeVox will still start, but offline architecture synthesis requires Ollama.
) else (
    echo [+] Ollama detected. Ensuring qwen2.5:1.5b tool-calling SLM is ready...
    ollama pull qwen2.5:1.5b
)

rem 4. Create / Activate Virtual Environment (.venv) & Install Backend Dependencies
if not exist ".venv\\Scripts\\python.exe" (
    echo [+] Creating Python virtual environment (.venv)...
    %PY_CMD% -m venv .venv
)

if exist ".venv\\Scripts\\python.exe" (
    set "ACTIVE_PYTHON=%REPO_ROOT%\\.venv\\Scripts\\python.exe"
    echo [+] Using virtual environment: %REPO_ROOT%\\.venv
) else (
    set "ACTIVE_PYTHON=%PY_CMD%"
)

echo [+] Installing/verifying backend Python dependencies...
"%ACTIVE_PYTHON%" -m pip install -r backend/requirements.txt

rem 5. Verify Node.js & Frontend Dependencies
where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [!] Node.js was not found in PATH.
    echo     Please install Node.js LTS from https://nodejs.org/ to run the frontend.
    pause
    exit /b 1
)

if not exist "frontend\\node_modules" (
    echo [+] Installing frontend npm packages (node_modules missing)...
    cd /d "%REPO_ROOT%\\frontend"
    call npm install
    cd /d "%REPO_ROOT%"
) else (
    echo [+] Frontend dependencies already installed.
)

rem 6. Start Servers
echo ==========================================
echo  Starting NodeVox Local Studio...
echo  Backend API:   http://127.0.0.1:8000
echo  Studio Canvas: http://127.0.0.1:5173
echo ==========================================

start "NodeVox Backend" cmd /k "cd /d "%REPO_ROOT%" && "%ACTIVE_PYTHON%" -m uvicorn backend.main:app --port 8000 --reload"

timeout /t 2 /nobreak >nul

start "NodeVox Frontend" cmd /k "cd /d "%REPO_ROOT%\\frontend" && npm run dev"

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

  const getNodeIcon = (icon: string) => {
    switch (icon) {
      case 'database':
        return <Database size={15} />;
      case 'cache':
        return <HardDrive size={15} />;
      case 'queue':
        return <Boxes size={15} />;
      case 'gateway':
        return <Activity size={15} />;
      case 'auth':
        return <KeyRound size={15} />;
      case 'storage':
        return <Cloud size={15} />;
      case 'client':
        return <Monitor size={15} />;
      default:
        return <Server size={15} />;
    }
  };

  return (
    <div className="landing-page">
      {/* Top Navbar */}
      <header className="site-nav">
        <div className="nav-inner">
          {/* Brand Left */}
          <div className="nav-brand-group">
            <div className="nav-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              <div className="nav-logo-icon">
                <Sparkles size={16} color="#ffffff" />
              </div>
              <span className="nav-logo-text">NodeVox</span>
            </div>
            <span className="nav-slm-pill">100% Local SLM</span>
          </div>

          {/* Navigation Links with Popover */}
          <nav className="nav-links">
            {/* Popover Menu Trigger (image_da9306.jpg style) */}
            <div className="nav-popover-trigger" ref={stackMenuRef}>
              <button
                type="button"
                className={`nav-link-btn ${isStackMenuOpen ? 'open' : ''}`}
                onClick={() => setIsStackMenuOpen(!isStackMenuOpen)}
                aria-expanded={isStackMenuOpen}
              >
                <span>Local Stack</span>
                <ChevronDown size={14} className="chevron-icon" />
              </button>

              {/* Popover Dropdown Card */}
              {isStackMenuOpen && (
                <div className="nav-popover-menu">
                  <div className="popover-grid">
                    {/* Left Feature Card (Golden / Amber Highlight) */}
                    <div className="popover-feature-card">
                      <div className="feature-card-glow" />
                      <div className="feature-card-badge">
                        <Lock size={12} color="#D97706" />
                        <span>Air-Gapped Privacy</span>
                      </div>
                      <h4>Zero-Cloud Engineering</h4>
                      <p>
                        Your proprietary distributed architectures, microservices, and databases are processed 100% on your CPU and local GPU.
                      </p>
                      <div className="feature-card-quote">
                        <span>"Zero external API keys. Zero cloud subscriptions. Complete sovereignty."</span>
                      </div>
                      <div className="feature-card-footer">
                        <button
                          type="button"
                          onClick={() => {
                            setIsStackMenuOpen(false);
                            onLaunchStudio();
                          }}
                          className="popover-launch-link"
                        >
                          <span>Open Studio</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Right Module Items */}
                    <div className="popover-items-list">
                      <div className="popover-module-item">
                        <div className="module-icon-box" style={{ background: '#FFFBEB', color: '#D97706' }}>
                          <Mic size={16} />
                        </div>
                        <div className="module-text">
                          <span className="module-title">Whisper + Silero VAD</span>
                          <span className="module-desc">Sub-second local voice capture with 8-bit quantization</span>
                        </div>
                      </div>

                      <div className="popover-module-item">
                        <div className="module-icon-box" style={{ background: '#EFF6FF', color: '#2563EB' }}>
                          <Cpu size={16} />
                        </div>
                        <div className="module-text">
                          <span className="module-title">Ollama SLM Tools</span>
                          <span className="module-desc">Tool calling via Qwen 2.5 1.5B or Llama 3.2 3B (~1.5GB VRAM)</span>
                        </div>
                      </div>

                      <div className="popover-module-item">
                        <div className="module-icon-box" style={{ background: '#F5F3FF', color: '#7C3AED' }}>
                          <Volume2 size={16} />
                        </div>
                        <div className="module-text">
                          <span className="module-title">Kokoro 24kHz TTS</span>
                          <span className="module-desc">Natural spoken feedback with instant barge-in interruption</span>
                        </div>
                      </div>

                      <div className="popover-module-item">
                        <div className="module-icon-box" style={{ background: '#ECFDF5', color: '#059669' }}>
                          <Layers size={16} />
                        </div>
                        <div className="module-text">
                          <span className="module-title">React Flow + Dagre</span>
                          <span className="module-desc">Dynamic non-overlapping tiered system layouts</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Popover Bottom Footer Bar */}
                  <div className="popover-bottom-bar">
                    <span className="popover-bottom-label">Resources:</span>
                    <a
                      href="https://github.com/prranavii/NodeVox"
                      target="_blank"
                      rel="noreferrer"
                      className="popover-bottom-link"
                    >
                      GitHub Repo
                    </a>
                    <a
                      href="https://github.com/prranavii/NodeVox/blob/main/README.md"
                      target="_blank"
                      rel="noreferrer"
                      className="popover-bottom-link"
                    >
                      Documentation
                    </a>
                    <a
                      href="https://github.com/prranavii/NodeVox/releases"
                      target="_blank"
                      rel="noreferrer"
                      className="popover-bottom-link"
                    >
                      Releases
                    </a>
                  </div>
                </div>
              )}
            </div>

            <a href="#why-local-slm" className="nav-link">
              Why Local SLM
            </a>
            <a href="#pipeline" className="nav-link">
              Pipeline
            </a>
            <a href="#quick-start" className="nav-link">
              Quick Start
            </a>
            <a href="#download" className="nav-link">
              Download
            </a>
          </nav>

          {/* Action CTAs Right */}
          <div className="nav-actions">
            <a
              href="https://github.com/prranavii/NodeVox"
              target="_blank"
              rel="noreferrer"
              className="nav-secondary-btn"
              title="View Source on GitHub"
            >
              <ExternalLink size={14} />
              <span>GitHub</span>
            </a>
            <button
              type="button"
              onClick={() => onLaunchStudio()}
              className="nav-primary-pill"
              title="Launch the live diagram studio"
            >
              <span>Launch Studio</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero-section">
        {/* Subtle Architectural Drafting Grid Background */}
        <div className="drafting-grid" />
        <div className="hero-warm-glow" />

        <div className="hero-container">
          {/* Trust / Local Stack Strip Above Headline */}
          <div className="stack-strip-pill">
            <span className="strip-label">Powered 100% locally by</span>
            <div className="strip-items">
              <span className="strip-badge">Ollama SLM</span>
              <span className="strip-dot">•</span>
              <span className="strip-badge">faster-whisper</span>
              <span className="strip-dot">•</span>
              <span className="strip-badge">Silero VAD</span>
              <span className="strip-dot">•</span>
              <span className="strip-badge">Kokoro TTS</span>
              <span className="strip-dot">•</span>
              <span className="strip-badge">React Flow</span>
            </div>
          </div>

          {/* Main Headline */}
          <h1 className="hero-headline">
            Design system architectures by voice, <br />
            <span className="editorial-emphasis">powered by local SLMs</span>
          </h1>

          {/* Subtitle */}
          <p className="hero-subtext">
            Speak or type your architecture ideas and watch live diagrams build themselves—100% offline on your machine.
          </p>

          {/* Hero Interactive Input / CTA Bar (image_da92e6.jpg inspiration) */}
          <form className="hero-input-bar" onSubmit={handleHeroSubmit}>
            <div className="hero-input-icon">
              <Mic size={18} color="#D97706" />
            </div>
            <input
              type="text"
              value={heroPrompt}
              onChange={(e) => setHeroPrompt(e.target.value)}
              placeholder="Describe a system (e.g., 'Connect API Gateway to Backend with Redis & Postgres')..."
              className="hero-text-input"
            />
            <button type="submit" className="hero-submit-pill">
              <span>Launch Studio</span>
              <ArrowRight size={15} />
            </button>
          </form>

          {/* Secondary Action Link */}
          <div className="hero-secondary-links">
            <a href="#download" className="hero-quick-link">
              <Download size={14} />
              <span>Download Local Windows Launcher (.ps1)</span>
            </a>
            <span className="hero-link-sep">•</span>
            <a href="#quick-start" className="hero-quick-link">
              <Terminal size={14} />
              <span>View CLI Setup Commands</span>
            </a>
          </div>
        </div>
      </section>

      {/* Interactive Architecture Showcase Card (image_da92e6.jpg Layout Reference) */}
      <section className="showcase-section">
        <div className="section-container">
          <div className="showcase-card">
            {/* Top Metric Bar with Light Gold Accents */}
            <div className="showcase-metrics-bar">
              <div className="metric-box">
                <div className="metric-num-row">
                  <span className="metric-number">{activeScenario.metrics.apiCost}</span>
                  <span className="metric-badge green">100% Free</span>
                </div>
                <span className="metric-label">Cloud API Cost</span>
              </div>

              <div className="metric-box">
                <div className="metric-num-row">
                  <span className="metric-number">{activeScenario.metrics.privacy}</span>
                  <span className="metric-badge amber">Zero Leak</span>
                </div>
                <span className="metric-label">Architecture Privacy</span>
              </div>

              <div className="metric-box">
                <div className="metric-num-row">
                  <span className="metric-number">{activeScenario.metrics.slmVram}</span>
                  <span className="metric-badge blue">qwen2.5:1.5b</span>
                </div>
                <span className="metric-label">SLM VRAM Footprint</span>
              </div>

              <div className="metric-box">
                <div className="metric-num-row">
                  <span className="metric-number">{activeScenario.metrics.latency}</span>
                  <span className="metric-badge purple">Full-Duplex</span>
                </div>
                <span className="metric-label">VAD Turn Latency</span>
              </div>
            </div>

            {/* Showcase Scenario Selector Tabs */}
            <div className="showcase-tabs-row">
              <span className="tabs-intro-label">Interactive Prompt Showcase:</span>
              <div className="scenario-pills">
                {PREVIEW_SCENARIOS.map((scenario) => (
                  <button
                    key={scenario.id}
                    type="button"
                    onClick={() => setActiveScenarioId(scenario.id)}
                    className={`scenario-pill ${activeScenarioId === scenario.id ? 'active' : ''}`}
                  >
                    <span>{scenario.title}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Live Interactive Preview Canvas Box */}
            <div className="preview-canvas-box">
              {/* Header inside canvas box */}
              <div className="canvas-preview-header">
                <div className="preview-user-turn">
                  <span className="preview-tag">Spoken Prompt:</span>
                  <span className="preview-quote">"{activeScenario.prompt}"</span>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchStudio(activeScenario.prompt)}
                  className="canvas-try-btn"
                  title="Open this diagram in Live Canvas Studio"
                >
                  <span>Open in Live Studio</span>
                  <ArrowRight size={13} />
                </button>
              </div>

              {/* Node & Edge Tiered Mock Diagram */}
              <div className="preview-diagram-stage">
                {/* Primary Ingestion & Compute Tier */}
                <div className="diagram-tier-row">
                  {activeScenario.tier1.map((item) => (
                    <React.Fragment key={item.node.id}>
                      <div className={`stage-node-card ${item.node.type}`}>
                        <div className="node-icon-bubble">{getNodeIcon(item.node.icon)}</div>
                        <div className="node-info">
                          <span className="node-label">{item.node.label}</span>
                          <span className="node-desc">{item.node.desc}</span>
                        </div>
                      </div>
                      {item.connectorToNext && (
                        <div className="stage-connector">
                          <span className="connector-badge">{item.connectorToNext}</span>
                          <div className="connector-line" />
                        </div>
                      )}
                    </React.Fragment>
                  ))}
                </div>

                {/* Branch Divider between Tiers */}
                {activeScenario.tier2 && activeScenario.tier2.length > 0 && (
                  <div className="diagram-branch-divider">
                    <div className="branch-line" />
                    <span className="branch-badge">
                      <ArrowDown size={11} />
                      <span>{activeScenario.branchLabel || 'Attached Services'}</span>
                    </span>
                    <div className="branch-line" />
                  </div>
                )}

                {/* Secondary Data & Persistence Tier */}
                {activeScenario.tier2 && activeScenario.tier2.length > 0 && (
                  <div className="diagram-tier-row tier-secondary">
                    {activeScenario.tier2.map((item) => (
                      <React.Fragment key={item.node.id}>
                        <div className={`stage-node-card ${item.node.type}`}>
                          <div className="node-icon-bubble">{getNodeIcon(item.node.icon)}</div>
                          <div className="node-info">
                            <span className="node-label">{item.node.label}</span>
                            <span className="node-desc">{item.node.desc}</span>
                          </div>
                        </div>
                        {item.connectorToNext && (
                          <div className="stage-connector">
                            <span className="connector-badge">{item.connectorToNext}</span>
                            <div className="connector-line" />
                          </div>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>

              {/* Spoken Reply Bubble */}
              <div className="preview-assistant-reply">
                <div className="reply-avatar">
                  <Sparkles size={14} color="#ffffff" />
                </div>
                <div className="reply-body">
                  <div className="reply-header">
                    <span className="reply-author">NodeVox Spoken Confirmation</span>
                    <span className="reply-badge">Kokoro 24kHz</span>
                  </div>
                  <p className="reply-text">"{activeScenario.assistantReply}"</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why Local SLM Section */}
      <section id="why-local-slm" className="features-section">
        <div className="section-container">
          <div className="section-header">
            <span className="section-badge">Privacy & Sovereignty</span>
            <h2>Why Build with Local Small Language Models?</h2>
            <p>
              Sending internal cloud blueprints or distributed microservice architectures to public LLM APIs risks proprietary data exposure.
              NodeVox runs sovereign SLMs locally on your own machine.
            </p>
          </div>

          <div className="features-grid">
            <div className="feature-card">
              <div className="feature-icon" style={{ background: '#FEF3C7', color: '#D97706' }}>
                <ShieldCheck size={20} />
              </div>
              <h3>100% Air-Gapped Privacy</h3>
              <p>
                Zero external telemetry, zero model training on your prompts, and zero cloud API keys. Your architecture state stays strictly on localhost.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon" style={{ background: '#EFF6FF', color: '#2563EB' }}>
                <Cpu size={20} />
              </div>
              <h3>Low-VRAM Tool Calling</h3>
              <p>
                Engineered for small parameter models like <strong>Qwen 2.5 1.5B</strong> (~1GB VRAM) and <strong>Llama 3.2 3B</strong>, delivering crisp diagram updates on consumer laptops.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon" style={{ background: '#ECFDF5', color: '#059669' }}>
                <Mic size={20} />
              </div>
              <h3>Offline Faster-Whisper STT</h3>
              <p>
                Combines 8-bit quantized <strong>faster-whisper</strong> with <strong>Silero VAD</strong> to capture continuous speech with natural pause detection and zero lag.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon" style={{ background: '#F5F3FF', color: '#7C3AED' }}>
                <Volume2 size={20} />
              </div>
              <h3>Spoken Confirmations via Kokoro</h3>
              <p>
                Offline 24kHz text-to-speech provides concise verbal confirmations with instant barge-in support when you speak or click.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon" style={{ background: '#FFF1F2', color: '#E11D48' }}>
                <Layers size={20} />
              </div>
              <h3>Dynamic Dagre Graph Layouts</h3>
              <p>
                Directed graph auto-layout arranges services, caches, queues, and databases into clean tiered hierarchies without wire crossing.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon" style={{ background: '#F0FDF4', color: '#16A34A' }}>
                <Workflow size={20} />
              </div>
              <h3>Multi-Canvas Workspace</h3>
              <p>
                Create, switch, rename, and export multiple system diagrams with persistent local storage and full-duplex WebSocket sync.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* End-to-End Pipeline Section */}
      <section id="pipeline" className="pipeline-section">
        <div className="section-container">
          <div className="section-header">
            <span className="section-badge">Architecture Flow</span>
            <h2>End-to-End Local Pipeline</h2>
            <p>
              How 16kHz audio frames and JSON controls traverse our local FastAPI backend and Web Audio stack:
            </p>
          </div>

          <div className="pipeline-flow-card">
            <div className="pipeline-step">
              <div className="step-num">01</div>
              <h4>Web Audio Capture</h4>
              <p>Browser streams 16kHz mono PCM16 audio chunks over WebSocket <code className="code-pill">/ws/voice</code></p>
            </div>

            <div className="step-arrow">➔</div>

            <div className="pipeline-step">
              <div className="step-num">02</div>
              <h4>Silero VAD & Whisper</h4>
              <p>Detects speech pauses and transcribes offline with int8 <code className="code-pill">faster-whisper</code></p>
            </div>

            <div className="step-arrow">➔</div>

            <div className="pipeline-step">
              <div className="step-num">03</div>
              <h4>Ollama SLM Tools</h4>
              <p>Executes diagram tools (<code className="code-pill">add_or_update_node</code>, <code className="code-pill">connect_nodes</code>)</p>
            </div>

            <div className="step-arrow">➔</div>

            <div className="pipeline-step">
              <div className="step-num">04</div>
              <h4>Canvas & Voice</h4>
              <p>Renders Dagre layout on React Flow and streams 24kHz Kokoro speech audio</p>
            </div>
          </div>
        </div>
      </section>

      {/* Download & Local Setup Section */}
      <section id="download" className="download-section">
        <div className="section-container">
          <div className="section-header">
            <span className="section-badge">Local Installation</span>
            <h2>Download for Windows (Local SLM Bundle)</h2>
            <p>
              Run NodeVox 100% locally with zero external dependencies, no cloud subscriptions, and full data privacy.
            </p>
          </div>

          {/* Download Launcher Card */}
          <div className="launcher-download-card">
            <div className="launcher-left">
              <div className="launcher-icon-box">
                <Monitor size={28} color="#D97706" />
              </div>
              <div className="launcher-text">
                <h3>Windows Quick-Start Launcher (One-Click PowerShell)</h3>
                <p>
                  Downloads <code className="code-pill">start-nodevox.ps1</code> to automatically verify Python, pull{' '}
                  <code className="code-pill">qwen2.5:1.5b</code> in Ollama, install dependencies, and launch NodeVox.
                </p>
                <div className="launcher-specs">
                  <span>Windows 10 / 11 (64-bit)</span>
                  <span>•</span>
                  <span>Python 3.11 or 3.12</span>
                  <span>•</span>
                  <span>Ollama with qwen2.5:1.5b</span>
                  <span>•</span>
                  <span>&gt;= 4GB RAM</span>
                </div>
              </div>
            </div>

            <div className="launcher-right">
              <button
                type="button"
                onClick={() => handleDownloadLauncherScript('ps1')}
                className="launcher-download-btn"
                title="Download start-nodevox.ps1 script"
              >
                <Download size={16} />
                <span>Download start-nodevox.ps1</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLauncherScript('bat')}
                className="launcher-download-btn-subtle"
                title="Download Windows Command Batch script"
              >
                <Download size={15} />
                <span>Download start-nodevox.bat</span>
              </button>
              <a
                href="/downloads/README-LOCAL-STUDIO.md"
                download="README-LOCAL-STUDIO.md"
                className="launcher-download-btn-subtle"
                title="Download Local Studio Setup Guide"
                style={{ textDecoration: 'none' }}
              >
                <FileText size={15} />
                <span>Quick-Start Guide (.md)</span>
              </a>
            </div>
          </div>

          {/* Manual CLI Commands */}
          <div id="quick-start" className="cli-commands-card">
            <div className="cli-card-top">
              <div className="cli-card-title">
                <Terminal size={17} color="#525866" />
                <span>Manual Command-Line Setup</span>
              </div>
              <div className="cli-os-switch">
                <button
                  type="button"
                  className={`os-btn ${activeOsTab === 'windows' ? 'active' : ''}`}
                  onClick={() => setActiveOsTab('windows')}
                >
                  Windows (PowerShell)
                </button>
                <button
                  type="button"
                  className={`os-btn ${activeOsTab === 'linux' ? 'active' : ''}`}
                  onClick={() => setActiveOsTab('linux')}
                >
                  Linux / macOS (Bash)
                </button>
              </div>
            </div>

            <div className="cli-terminal-body">
              {activeOsTab === 'windows' ? (
                <div className="terminal-code-block">
                  <div className="terminal-actions">
                    <span className="terminal-shell-label">PowerShell</span>
                    <button
                      type="button"
                      className="terminal-copy-btn"
                      onClick={() =>
                        handleCopy(
                          `# 1. Clone repository\ngit clone https://github.com/prranavii/NodeVox.git\ncd NodeVox\n\n# 2. Pull local SLM in Ollama\nollama pull qwen2.5:1.5b\n\n# 3. Install backend dependencies\npip install -r backend/requirements.txt\n\n# 4. Start FastAPI backend (port 8000)\npython -m uvicorn backend.main:app --reload --port 8000\n\n# 5. In a second terminal, start frontend canvas\ncd frontend\nnpm install\nnpm run dev`,
                          1
                        )
                      }
                    >
                      {copiedCodeIdx === 1 ? <Check size={14} color="#059669" /> : <Copy size={14} />}
                      <span>{copiedCodeIdx === 1 ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre>
                    <code>{`# 1. Clone repository
git clone https://github.com/prranavii/NodeVox.git
cd NodeVox

# 2. Pull recommended local SLM in Ollama
ollama pull qwen2.5:1.5b

# 3. Install backend dependencies
pip install -r backend/requirements.txt

# 4. Start FastAPI backend server (Port 8000)
python -m uvicorn backend.main:app --reload --port 8000

# 5. In a second terminal, start frontend canvas (Port 5173)
cd frontend
npm install
npm run dev`}</code>
                  </pre>
                </div>
              ) : (
                <div className="terminal-code-block">
                  <div className="terminal-actions">
                    <span className="terminal-shell-label">Bash</span>
                    <button
                      type="button"
                      className="terminal-copy-btn"
                      onClick={() =>
                        handleCopy(
                          `# 1. Clone repository\ngit clone https://github.com/prranavii/NodeVox.git\ncd NodeVox\n\n# 2. Pull local SLM in Ollama\nollama pull qwen2.5:1.5b\n\n# 3. Install eSpeak-NG and backend dependencies\nsudo apt-get install -y espeak-ng\npip install -r backend/requirements.txt\n\n# 4. Start FastAPI backend\npython3 -m uvicorn backend.main:app --reload --port 8000\n\n# 5. In another terminal, start frontend\ncd frontend && npm install && npm run dev`,
                          2
                        )
                      }
                    >
                      {copiedCodeIdx === 2 ? <Check size={14} color="#059669" /> : <Copy size={14} />}
                      <span>{copiedCodeIdx === 2 ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre>
                    <code>{`# 1. Clone repository
git clone https://github.com/prranavii/NodeVox.git
cd NodeVox

# 2. Pull recommended local SLM in Ollama
ollama pull qwen2.5:1.5b

# 3. Install eSpeak-NG and backend dependencies
sudo apt-get install -y espeak-ng
pip install -r backend/requirements.txt

# 4. Start FastAPI backend server (Port 8000)
python3 -m uvicorn backend.main:app --reload --port 8000

# 5. In a second terminal, start frontend canvas (Port 5173)
cd frontend && npm install && npm run dev`}</code>
                  </pre>
                </div>
              )}
            </div>

            <div className="cli-card-footer-links">
              <a
                href="https://github.com/prranavii/NodeVox/releases"
                target="_blank"
                rel="noreferrer"
                className="cli-footer-link"
              >
                <Download size={14} />
                <span>Download GitHub Releases (.zip archive)</span>
                <ExternalLink size={13} />
              </a>
              <a
                href="https://github.com/prranavii/NodeVox"
                target="_blank"
                rel="noreferrer"
                className="cli-footer-link"
              >
                <FileCode size={14} />
                <span>GitHub Repository & Documentation</span>
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="site-footer">
        <div className="section-container">
          <div className="footer-inner">
            <div className="footer-brand">
              <div className="nav-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
                <div className="nav-logo-icon">
                  <Sparkles size={15} color="#ffffff" />
                </div>
                <span className="nav-logo-text">NodeVox</span>
              </div>
              <span className="footer-tagline">100% Local & Sovereign Architecture Modeling</span>
            </div>

            <div className="footer-links-group">
              <a href="https://github.com/prranavii/NodeVox" target="_blank" rel="noreferrer">
                GitHub
              </a>
              <a href="https://github.com/prranavii/NodeVox/blob/main/README.md" target="_blank" rel="noreferrer">
                Docs
              </a>
              <a href="https://github.com/prranavii/NodeVox/releases" target="_blank" rel="noreferrer">
                Releases
              </a>
              <a href="https://github.com/prranavii/NodeVox/issues" target="_blank" rel="noreferrer">
                Issues
              </a>
            </div>

            <div className="footer-cta-col">
              <button
                type="button"
                onClick={() => onLaunchStudio()}
                className="footer-launch-pill"
              >
                <span>Launch Studio</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="footer-bottom-bar">
            <span>NodeVox • Local SLM System Design Partner • MIT License • Built with React Flow, Dagre, Ollama & Kokoro</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
