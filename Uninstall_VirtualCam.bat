@echo off
echo Uninstalling Aerocam Virtual Camera...
"%SystemRoot%\System32\regsvr32.exe" /u /s "%~dp0AerocamVcam.dll"
if %errorlevel%==0 (
  echo [OK] Aerocam Virtual Camera unregistered.
) else (
  echo [INFO] Please run as Administrator to unregister AerocamVcam.dll.
)
pause
