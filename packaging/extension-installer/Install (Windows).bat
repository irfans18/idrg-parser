@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "EXT=%~dp0extension"
if not exist "%EXT%\manifest.json" (
  echo Could not find the extension folder.
  echo Unzip the full package first, then run this installer again.
  echo.
  pause
  exit /b 1
)

start "" explorer "%EXT%"

where chrome >nul 2>&1
if %ERRORLEVEL%==0 (
  start "" chrome "chrome://extensions"
  goto :instructions
)

if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "chrome://extensions"
  goto :instructions
)

if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "chrome://extensions"
  goto :instructions
)

where msedge >nul 2>&1
if %ERRORLEVEL%==0 (
  start "" msedge "edge://extensions"
  goto :instructions
)

echo Could not auto-open Chrome. Open chrome://extensions manually.

:instructions
echo.
echo Install iDRG PDC/AX Copier
echo =========================
echo.
echo 1. In Chrome, turn ON Developer mode (top-right toggle).
echo 2. Click "Load unpacked".
echo 3. Select the "extension" folder that just opened in Explorer
echo    (it must contain manifest.json).
echo 4. Done — open INA Grouper to use the copy controls.
echo.
echo Keep this unzipped folder on disk. Chrome loads from that path.
echo.
pause
