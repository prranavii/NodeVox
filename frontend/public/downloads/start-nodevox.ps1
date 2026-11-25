# NodeVox One-Click Local Launcher (PowerShell)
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

if ((-not (Test-Path "backend\main.py")) -or (-not (Test-Path "frontend\package.json"))) {
    if (Test-Path "NodeVox\backend\main.py") {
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
        if (-not (Test-Path "NodeVox\backend\main.py")) {
            Write-Host "[!] Failed to clone repository into '$scriptDir\NodeVox'." -ForegroundColor Red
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
$venvPython = Join-Path $venvDir "Scripts\python.exe"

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

if (Test-Path "frontend\package.json") {
    if (-not (Test-Path "frontend\node_modules")) {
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

$frontendCmd = "Set-Location '$repoRoot\frontend'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCmd

Start-Sleep -Seconds 3
Start-Process "http://127.0.0.1:5173"
