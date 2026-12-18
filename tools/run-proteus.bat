@echo off
setlocal
cd /d "%~dp0.."
call "%~dp0demo-config.bat"
title DEMO - Proteus

set "PROTEUS_PROJECT=%~dp0..\simulation\Smart_Irrigation_RPi5.pdsprj"

if not exist "%PROTEUS_PROJECT%" (
    echo Proteus project not found.
    echo %PROTEUS_PROJECT%
    pause
    exit /b 1
)

echo Opening Proteus project:
echo %PROTEUS_PROJECT%

start "" "%PROTEUS_PROJECT%"
if errorlevel 1 pause