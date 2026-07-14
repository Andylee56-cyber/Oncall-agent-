@echo off
setlocal
cd /d "%~dp0"

echo ====================================
echo Stopping SuperBizAgent
echo ====================================
echo.

echo [1/4] Stopping FastAPI...
taskkill /FI "WINDOWTITLE eq SuperBizAgent API*" /F >nul 2>&1
if errorlevel 1 goto :fastapi_skip
echo [OK] FastAPI stopped
goto :fastapi_done
:fastapi_skip
echo [INFO] FastAPI not running
:fastapi_done
echo.

echo [2/4] Stopping CLS MCP...
taskkill /FI "WINDOWTITLE eq CLS MCP Server*" /F >nul 2>&1
if errorlevel 1 goto :cls_skip
echo [OK] CLS MCP stopped
goto :cls_done
:cls_skip
echo [INFO] CLS MCP not running
:cls_done
echo.

echo [3/4] Stopping Monitor MCP...
taskkill /FI "WINDOWTITLE eq Monitor MCP Server*" /F >nul 2>&1
if errorlevel 1 goto :mon_skip
echo [OK] Monitor MCP stopped
goto :mon_done
:mon_skip
echo [INFO] Monitor MCP not running
:mon_done
echo.

echo [4/4] Stopping Milvus...
docker ps -q --filter "name=milvus" 2>nul | findstr /r "." >nul
if errorlevel 1 goto :milvus_skip
docker compose -f vector-database.yml down
if errorlevel 1 goto :milvus_err
echo [OK] Milvus stopped
goto :milvus_done
:milvus_err
echo [ERROR] Failed to stop Docker containers
goto :milvus_done
:milvus_skip
echo [INFO] Milvus not running
:milvus_done
echo.

echo ====================================
echo All services stopped
echo ====================================
echo.
echo Tip: to remove Docker volumes too, run:
echo   docker compose -f vector-database.yml down -v
echo.
pause
