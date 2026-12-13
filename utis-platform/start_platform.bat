@echo off
title Urban Transport Intelligence System (UTIS) - Platform Launcher
color 0B

echo ===============================================================================
echo       URBAN TRANSPORT INTELLIGENCE SYSTEM (UTIS)
echo       Pune Metropolitan Transit Operations ^& Vision Intelligence
echo ===============================================================================
echo.

set "ROOT_DIR=%~dp0"

echo [*] Starting Backend REST API Server on http://localhost:5000...
start "UTIS Backend API (Port 5000)" /B node "%ROOT_DIR%backend\server.js"

timeout /t 2 /nobreak >nul

echo [*] Starting Vite React + TypeScript Frontend on http://localhost:5173...
start "UTIS Frontend Web Portal" cmd /c "cd /d ""%ROOT_DIR%frontend"" && npm run dev -- --host 127.0.0.1 --port 5173"

timeout /t 3 /nobreak >nul

echo [*] Launching Web Browser at http://127.0.0.1:5173...
start http://127.0.0.1:5173

echo.
echo [OK] Platform is running!
echo Press any key to close this launcher window (services keep running in background).
pause >nul
