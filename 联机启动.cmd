@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is required. & pause & exit /b 1)
if not defined PORT set "PORT=8787"
start "" "http://localhost:%PORT%/"
node server.js
pause
