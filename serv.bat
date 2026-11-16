@echo off
color 17
chcp 65001 > nul
setlocal enableextensions enabledelayedexpansion

set "PROJECT_CONFIG=%~dp0config\project.defaults.json"
for /f "usebackq delims=" %%A in (`powershell -NoProfile -Command "(Get-Content -Raw '%PROJECT_CONFIG%' | ConvertFrom-Json).local.loopbackHost"`) do set "LOCAL_HOST=%%A"
for /f "usebackq delims=" %%A in (`powershell -NoProfile -Command "(Get-Content -Raw '%PROJECT_CONFIG%' | ConvertFrom-Json).local.apiBindHost"`) do set "API_HOST=%%A"
for /f "usebackq delims=" %%A in (`powershell -NoProfile -Command "(Get-Content -Raw '%PROJECT_CONFIG%' | ConvertFrom-Json).local.apiPort"`) do set "API_PORT=%%A"
for /f "usebackq delims=" %%A in (`powershell -NoProfile -Command "(Get-Content -Raw '%PROJECT_CONFIG%' | ConvertFrom-Json).local.oracleDsn"`) do set "DEFAULT_ORACLE_DSN=%%A"

if defined TMS_LOCAL_HOST set "LOCAL_HOST=%TMS_LOCAL_HOST%"
if defined TMS_API_BIND_HOST set "API_HOST=%TMS_API_BIND_HOST%"
if defined TMS_API_PORT set "API_PORT=%TMS_API_PORT%"

set "API_DIR=%~dp0api\wms_api_server"

rem Oracle charset: CL8MSWIN1251/WE8MSWIN1251 databases need explicit NLS_LANG for
rem python-oracledb thin mode to decode Cyrillic correctly. Without this,
rem VARCHAR2 columns with Cyrillic data return "?????????" instead of actual text.
if not defined NLS_LANG set "NLS_LANG=AMERICAN_AMERICA.AL32UTF8"

if not defined WMS_ORACLE_USER set "WMS_ORACLE_USER=RABAEV"
if not defined WMS_ORACLE_PASSWORD set "WMS_ORACLE_PASSWORD=RABAEVWMS"
if not defined WMS_ORACLE_DSN set "WMS_ORACLE_DSN=%DEFAULT_ORACLE_DSN%"
if not defined WMS_CORS_ORIGINS set "WMS_CORS_ORIGINS=*"
if not defined WMS_API_AUDIT_ENABLED set "WMS_API_AUDIT_ENABLED=1"
if not defined WMS_API_AUDIT_LOCAL_DIR set "WMS_API_AUDIT_LOCAL_DIR=runtime\api_audit"
if not defined WMS_API_REPLAY_BASE_URL set "WMS_API_REPLAY_BASE_URL=http://%LOCAL_HOST%:%API_PORT%"
if not defined WMS_ADMIN_AUTH_ENABLED set "WMS_ADMIN_AUTH_ENABLED=1"
rem Optional national road graph; used only when the primary OSRM cannot cover the points.
if not defined OSRM_FALLBACK_URL set "OSRM_FALLBACK_URL=http://127.0.0.1:5017"

if not exist "%API_DIR%\app\main.py" (
  color 4F
  echo API server was not found: %API_DIR%
  pause
  exit /b 1
)

echo Checking port %API_PORT%...
if "%TMS_SKIP_PORT_CLEANUP%"=="1" goto api_port_checked
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\kill-port.ps1" -Port %API_PORT% -CommandLineLike "*uvicorn app.main:app*--port %API_PORT%*" -WaitSeconds 2 -FailIfBusy
if errorlevel 1 (
  color 4F
  echo API port cleanup failed.
  pause
  exit /b 1
)
:api_port_checked

cd /d "%API_DIR%"

set "PYTHON_CMD=python.exe"
if exist ".venv\Scripts\python.exe" set "PYTHON_CMD=.venv\Scripts\python.exe"
if defined TMS_PYTHON_CMD set "PYTHON_CMD=%TMS_PYTHON_CMD%"

echo Starting WMS API server...
echo   WMS_ORACLE_USER=%WMS_ORACLE_USER%
echo   WMS_ORACLE_DSN=%WMS_ORACLE_DSN%
echo   WMS_CORS_ORIGINS=%WMS_CORS_ORIGINS%
echo   WMS_API_AUDIT_ENABLED=%WMS_API_AUDIT_ENABLED%
echo   WMS_ADMIN_AUTH_ENABLED=%WMS_ADMIN_AUTH_ENABLED%
echo   Admin users are read from Oracle RUSERS/USER_GROUP/RIGHTS
echo   URL=http://%LOCAL_HOST%:%API_PORT%/docs
set "API_RELOAD_ARG=--reload"
rem Stable integration runs can disable the Windows reload supervisor.
if "%TMS_API_RELOAD%"=="0" set "API_RELOAD_ARG="
"%PYTHON_CMD%" -m uvicorn app.main:app --host %API_HOST% --port %API_PORT% %API_RELOAD_ARG% --no-use-colors

color 80
echo Server exited. You can close this window.
pause
exit /b
