@echo off
setlocal
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo Zainstaluj Node.js 24 LTS: https://nodejs.org/
  pause
  exit /b 1
)
where git >nul 2>nul
if errorlevel 1 (
  echo Zainstaluj Git: https://git-scm.com/download/win
  pause
  exit /b 1
)
node "%~dp0local\manager.mjs" install
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
