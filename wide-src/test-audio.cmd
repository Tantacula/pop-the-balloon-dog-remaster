@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
call "%ProgramFiles(x86)%\Microsoft Visual Studio\2019\BuildTools\VC\Auxiliary\Build\vcvars32.bat"
if errorlevel 1 exit /b 1
if not exist check mkdir check
cl /nologo /O2 /MT /EHsc /std:c++17 /D_CRT_SECURE_NO_WARNINGS audio_test.cpp user32.lib ole32.lib xaudio2.lib /Focheck\audio_test.obj /Fecheck\audio_test.exe
if errorlevel 1 exit /b 1
check\audio_test.exe
