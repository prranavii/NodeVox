@echo off
setlocal enabledelayedexpansion

echo ==========================================
echo          NodeVox Local Launcher
echo  100%% Offline, Voice Architecture Studio
echo ==========================================

rem 1. Set working directory to script location
cd /d "%~dp0"

rem Check if repository exists in current folder, else clone from GitHub
if not exist "backend\main.py" (
    if exist "NodeVox\backend\main.py" (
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
        if not exist "NodeVox\backend\main.py" (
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
if not exist ".venv\Scripts\python.exe" (
    echo [+] Creating Python virtual environment (.venv)...
    %PY_CMD% -m venv .venv
)

if exist ".venv\Scripts\python.exe" (
    set "ACTIVE_PYTHON=%REPO_ROOT%\.venv\Scripts\python.exe"
    echo [+] Using virtual environment: %REPO_ROOT%\.venv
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

if not exist "frontend\node_modules" (
    echo [+] Installing frontend npm packages (node_modules missing)...
    cd /d "%REPO_ROOT%\frontend"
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

start "NodeVox Frontend" cmd /k "cd /d "%REPO_ROOT%\frontend" && npm run dev"

timeout /t 3 /nobreak >nul
start http://127.0.0.1:5173
