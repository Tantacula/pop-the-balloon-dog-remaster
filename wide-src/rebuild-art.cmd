@echo off
setlocal DisableDelayedExpansion
call "%~dp0..\build-art.cmd" %*
exit /b %errorlevel%
