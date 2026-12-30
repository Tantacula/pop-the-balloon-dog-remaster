@echo off
setlocal DisableDelayedExpansion
node "%~dp0..\build.mjs"
exit /b %errorlevel%
