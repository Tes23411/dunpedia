@echo off
setlocal
cd /d "%~dp0"
set "BASE=%~1"
if "%BASE%"=="" set "BASE=http://localhost/dun-build"
php "dun-private\verify.php" "%BASE%"
exit /b %errorlevel%
