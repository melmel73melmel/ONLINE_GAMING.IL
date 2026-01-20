@echo off
title ONLINE_GAMING.IL Control Panel
echo =========================================
echo    ONLINE_GAMING.IL - STARTUP SCRIPT
echo =========================================
echo.

:: Check for node_modules
if not exist node_modules (
    echo [ERROR] Dependencies missing!
    echo Installing required packages...
    npm install express playwright body-parser cors uuid
    echo.
)

:: Check for Playwright
if not exist %USERPROFILE%\AppData\Local\ms-playwright (
    echo [INFO] Installing Chromium for Playwright...
    npx playwright install chromium
)

echo [SUCCESS] Everything looks good. Starting the server...
echo Access the site at: http://localhost:3000
echo.
node server.js
pause
