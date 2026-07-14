@echo off
setlocal
cd /d "%~dp0"

echo ====================================
echo Starting SuperBizAgent
echo ====================================
echo.

set "PYTHON_CMD=.venv\Scripts\python.exe"

if exist ".venv\Scripts\python.exe" goto :start_services

echo [1/4] Checking Python...
python --version
if errorlevel 1 goto :no_python
echo.

echo [2/4] Creating virtualenv...
python -m venv .venv
if errorlevel 1 goto :venv_failed
echo.

echo [3/4] Installing dependencies, please wait...
".venv\Scripts\python.exe" -m pip install --upgrade pip -q
".venv\Scripts\python.exe" -m pip install -e . -i https://pypi.tuna.tsinghua.edu.cn/simple
if errorlevel 1 goto :deps_failed
echo [OK] Setup complete
echo.

:start_services
if exist ".venv\Scripts\python.exe" goto :venv_ok
goto :venv_failed

:venv_ok
echo [OK] Using existing virtualenv
".venv\Scripts\python.exe" --version
echo.
echo [4/4] Starting services...
echo.

echo Starting Milvus...
docker ps -q --filter "name=milvus-standalone" 2>nul | findstr /r "." >nul
if errorlevel 1 goto :start_milvus
echo [OK] Milvus already running
goto :milvus_ready

:start_milvus
docker compose -f vector-database.yml up -d
if errorlevel 1 goto :docker_failed
echo [INFO] Waiting for Milvus 10s...
timeout /t 10 /nobreak >nul

:milvus_ready
echo.

echo Starting CLS MCP...
start "CLS MCP Server" /min "%PYTHON_CMD%" mcp_servers\cls_server.py
timeout /t 2 /nobreak >nul

echo Starting Monitor MCP...
start "Monitor MCP Server" /min "%PYTHON_CMD%" mcp_servers\monitor_server.py
timeout /t 2 /nobreak >nul

echo Starting FastAPI...
start "SuperBizAgent API" "%PYTHON_CMD%" -m uvicorn app.main:app --host 0.0.0.0 --port 9900
echo [INFO] Waiting for API 15s...
timeout /t 15 /nobreak >nul
echo.

curl -s http://localhost:9900/health >nul 2>&1
if errorlevel 1 goto :health_warn
echo [OK] FastAPI is healthy
echo Uploading aiops-docs...
for %%f in (aiops-docs\*.md) do (
    echo   upload: %%~nxf
    curl -s -X POST http://localhost:9900/api/upload -F "file=@%%f" >nul 2>&1
)
echo [OK] Docs uploaded
goto :done

:health_warn
echo [WARN] Service may still be starting, wait a bit more

:done
echo.
echo ====================================
echo Startup complete
echo ====================================
echo Web UI:  http://localhost:9900
echo API Docs: http://localhost:9900/docs
echo Stop with: stop-windows.bat
echo ====================================
pause
exit /b 0

:no_python
echo [ERROR] Python not found. Install Python 3.13 first.
pause
exit /b 1

:venv_failed
echo [ERROR] Failed to create virtualenv
pause
exit /b 1

:deps_failed
echo [ERROR] Dependency install failed
pause
exit /b 1

:docker_failed
echo [ERROR] Docker start failed. Start Docker Desktop first.
pause
exit /b 1
