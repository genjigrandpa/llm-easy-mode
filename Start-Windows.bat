@echo off
rem Double-click this file to start the chat on Windows.
rem It runs scripts\bootstrap.ps1, which checks for Node.js, fetches a private copy if it is
rem missing, and then starts the chat. Nothing is installed system-wide.
setlocal
title Local AI Chat
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bootstrap.ps1"
if errorlevel 1 (
  echo.
  echo Press any key to close this window.
  pause >nul
)
endlocal
