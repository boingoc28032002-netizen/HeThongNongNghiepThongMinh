@echo off
setlocal
cd /d "%~dp0.."
call "%~dp0demo-config.bat"
title DEMO - Proteus
if not exist "simulation\Smart_Irrigation_RPi5.pdsprj" (
 echo Proteus project not found.
 pause
 exit /b 1
)
start "" "%CD%\simulation\Smart_Irrigation_RPi5.pdsprj"
if errorlevel 1 pause
