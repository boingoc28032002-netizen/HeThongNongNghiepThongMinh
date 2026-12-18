@echo off
set "DEMO_PORT=8090"
set "IRRIGATION_SYNC_TOKEN=YOUR_PRIVATE_TOKEN"
set "DEMO_DB=%~dp0..\..\Protus\irrigation_data\irrigation.db"
set "MOSQ=C:\Program Files\mosquitto\mosquitto.exe"
set "DEMO_URL=http://127.0.0.1:%DEMO_PORT%"
