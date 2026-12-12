@echo off
cd /d "%~dp0"
echo Starting the sheet server and the attendance app...
start "Egbe sheet" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
npm run dev
