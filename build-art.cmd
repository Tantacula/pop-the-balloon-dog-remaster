@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
python -B wide-src\build_art.py %*
exit /b %errorlevel%
