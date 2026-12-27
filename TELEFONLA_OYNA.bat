@echo off
setlocal EnableExtensions DisableDelayedExpansion
title STREET GRUDGE - Telefonla oyna
if not exist "%~dp0phone\relay.js" (
  echo Dosyalar eksik. Zip'i once klasore cikar, sonra bu dosyayi oradan ac.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden kur, sonra tekrar ac.
  pause
  exit /b 1
)
node "%~dp0phone\relay.js" --internet --open
pause
endlocal
