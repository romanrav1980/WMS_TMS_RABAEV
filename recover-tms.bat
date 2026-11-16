@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\recover-tms.ps1"
exit /b %errorlevel%
