@echo off
setlocal
cd /d "%~dp0"
python scripts\start_local.py %*
if errorlevel 1 (
    echo.
    echo PureStem local launcher exited with an error.
    pause
)
