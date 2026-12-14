@echo off
setlocal EnableExtensions
cd /d "%~dp0"
set "DEST=www\dun-build\vendor\maplibre"
set "VERSION=5.24.1"
set "BASE=https://cdn.jsdelivr.net/npm/maplibre-gl@%VERSION%"
if not exist "%DEST%" mkdir "%DEST%"
call :download "dist/maplibre-gl.js" "maplibre-gl.js"
if errorlevel 1 exit /b 1
call :download "dist/maplibre-gl.css" "maplibre-gl.css"
if errorlevel 1 exit /b 1
call :download "LICENSE.txt" "LICENSE.txt"
if errorlevel 1 exit /b 1
echo MapLibre %VERSION% installed locally.
exit /b 0
:download
if exist "%DEST%\%~2" (
  for %%F in ("%DEST%\%~2") do if %%~zF GTR 0 exit /b 0
)
where curl.exe >nul 2>&1
if errorlevel 1 (
  echo curl.exe is required. Copy the matching MapLibre files from your other device or install curl.
  exit /b 1
)
echo Downloading %~2...
curl.exe --fail --location --retry 2 --connect-timeout 15 --max-time 180 "%BASE%/%~1" --output "%DEST%\%~2.part"
if errorlevel 1 (
  if exist "%DEST%\%~2.part" del "%DEST%\%~2.part"
  echo Download failed. Check internet connection or copy the pinned version from the old device.
  exit /b 1
)
move /y "%DEST%\%~2.part" "%DEST%\%~2" >nul
if errorlevel 1 exit /b 1
exit /b 0
