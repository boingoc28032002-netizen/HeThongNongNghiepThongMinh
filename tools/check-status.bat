@echo off
setlocal
cd /d "%~dp0.."
call "%~dp0demo-config.bat"
title DEMO - Status
for %%P in (1883 9001 %DEMO_PORT%) do (
 echo ==== PORT %%P ====
 netstat -ano -p tcp | findstr /R /C:":%%P .*LISTENING" || echo NOT LISTENING
)
sc query mosquitto
if exist "%DEMO_DB%" (echo Database found: %DEMO_DB%) else (echo Database NOT FOUND: %DEMO_DB%)
echo Listening ports do not prove application health.
pause
