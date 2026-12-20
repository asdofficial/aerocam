@echo off
echo Installing Aerocam Virtual Camera...
regsvr32 /s "%~dp0AerocamVcam.dll"
if %errorlevel%==0 (
  echo [OK] Aerocam Virtual Camera registered.
) else (
  echo [INFO] Please run as Administrator to register AerocamVcam.dll.
)
pause
