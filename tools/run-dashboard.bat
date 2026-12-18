@echo off
setlocal
cd /d "%~dp0.."
call "%~dp0demo-config.bat"
where py >nul 2>&1 || (echo Python launcher not found.& pause & exit /b 1)
start "DEMO - server" py -u "%~dp0demo-supervisor.py" server
