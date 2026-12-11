@echo off
rem Double-click to set up the AI TRADE Control Center app project on Windows. Needs Node.js 20 LTS+ (nodejs.org).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
echo.
pause
