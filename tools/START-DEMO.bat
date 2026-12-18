@echo off
setlocal
cd /d "%~dp0.."
call "%~dp0demo-config.bat"
title DEMO - Launcher
echo Start only once. Close old demo windows first.
call "%~dp0run-broker.bat"
call "%~dp0run-dashboard.bat"
call "%~dp0run-proteus.bat"
echo Start simulation in Proteus and confirm Broker and HTTP are ready.
pause
call "%~dp0run-sync-worker.bat"
call "%~dp0check-status.bat"
