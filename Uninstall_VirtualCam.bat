@echo off
echo Uninstalling Aerocam Virtual Camera...
regsvr32 /u /s "%~dp0AerocamVcam.dll"
echo [OK] Unregistered.
pause
