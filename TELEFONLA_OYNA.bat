@echo off
setlocal EnableExtensions DisableDelayedExpansion
title STREET GRUDGE - Telefonla oyna
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden kur, sonra tekrar ac.
  pause
  exit /b 1
)
node "%~dp0phone\relay.js" --open
pause
endlocal
