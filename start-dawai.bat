@echo off
rem Double-click to start Dawai Dost, then open http://localhost:8787
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
findstr /r /c:"^GEMINI_API_KEY=..*" .env >nul 2>nul || echo WARNING: GEMINI_API_KEY is empty in .env - AI features will not work until you add it.
start "" http://localhost:8787
node server\server.js
pause
