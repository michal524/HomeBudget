@echo off
setlocal
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo Zainstaluj Node.js 24 LTS: https://nodejs.org/
  pause
  exit /b 1
)
node "%~dp0local\manager.mjs" restore
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
