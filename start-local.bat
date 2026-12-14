@echo off
setlocal
cd /d "%~dp0"
where php >nul 2>&1
if errorlevel 1 (
  echo Open Laragon Terminal first.
  exit /b 1
)
echo Start MySQL in Laragon. Keep this terminal open while using the site.
echo http://127.0.0.1:8000/dun-build/index.html?state=Melaka
php -S 127.0.0.1:8000 -t "%~dp0www"
