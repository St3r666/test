@echo off
title Echoes of the Wild - Hyrule Open World Launcher
cd /d "%~dp0"
echo ====================================================
echo   Echoes of the Wild - Zelda-Style 3D Open World
echo   Launching local Windows game server...
echo ====================================================
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
start "" /b cmd /c "npm run dev -- --port 5173"
timeout /t 2 /nobreak >nul
where msedge >nul 2>nul
if %errorlevel%==0 (
  start msedge --app=http://127.0.0.1:5173 --start-maximized
) else (
  start http://127.0.0.1:5173
)
