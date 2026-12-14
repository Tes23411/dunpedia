@echo off
setlocal EnableExtensions
cd /d "%~dp0"
echo === DUNpedia setup - through Step 13F ===
echo Start MySQL in Laragon before continuing.
where php >nul 2>&1
if errorlevel 1 goto no_php
php -r "exit(extension_loaded('pdo_mysql') ? 0 : 1);"
if errorlevel 1 goto no_pdo
if not exist "dun-private\records.json" goto missing
if not exist "dun-private\geometry\Melaka.geojson" goto missing
if not exist "dun-private\geometry\Johor.geojson" goto missing
call "%~dp0install-maplibre.bat"
if errorlevel 1 goto failed
php -d memory_limit=512M "dun-private\import.php"
if errorlevel 1 goto failed
echo.
echo Setup completed. If Laragon document root is %~dp0www, open:
echo http://localhost/dun-build/index.html?state=Melaka
echo Otherwise run start-local.bat to serve the project on port 8000.
echo Use setup-github.bat to initialize and optionally publish a private GitHub repo.
exit /b 0
:no_php
echo PHP not found. Open Laragon Terminal and run this batch file again.
goto failed
:no_pdo
echo PHP PDO MySQL extension is not enabled. Enable pdo_mysql in Laragon.
goto failed
:missing
echo Source dataset missing. Extract the entire ZIP before running setup.
:failed
echo Setup did not complete. Read the error above and README.md.
exit /b 1
