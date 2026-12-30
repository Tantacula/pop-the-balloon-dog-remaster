@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
call "%ProgramFiles(x86)%\Microsoft Visual Studio\2019\BuildTools\VC\Auxiliary\Build\vcvars32.bat"
if errorlevel 1 exit /b 1
python build.py %*
