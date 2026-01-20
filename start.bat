@echo off
title ONLINE_GAMING.IL Startup
echo =========================================
echo    ONLINE_GAMING.IL - STARTUP SCRIPT
echo =========================================
echo.

:: Check for node_modules
if not exist node_modules (
    echo Dependencies not found. Installing...
    call npm install express body-parser cors uuid playwright
)

echo Starting server...
node server.js
pause
