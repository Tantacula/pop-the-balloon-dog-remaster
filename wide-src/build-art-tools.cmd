@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
call "%ProgramFiles(x86)%\Microsoft Visual Studio\2019\BuildTools\VC\Auxiliary\Build\vcvars32.bat"
if errorlevel 1 exit /b 1
set "flags=/nologo /O2 /MT /EHsc /std:c++17 /D_CRT_SECURE_NO_WARNINGS"
cl %flags% paint.cpp gdiplus.lib
if errorlevel 1 exit /b 1
cl %flags% gallery.cpp gdiplus.lib user32.lib gdi32.lib
if errorlevel 1 exit /b 1
cl %flags% landmarks.cpp gdiplus.lib
if errorlevel 1 exit /b 1
