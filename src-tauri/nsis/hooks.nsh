!macro NSIS_HOOK_PREINSTALL
  ${If} ${FileExists} "$INSTDIR\resources\AerocamVcam.dll"
    Delete "$INSTDIR\resources\AerocamVcam.dll.old"
    Rename "$INSTDIR\resources\AerocamVcam.dll" "$INSTDIR\resources\AerocamVcam.dll.old"
    ${If} ${FileExists} "$INSTDIR\resources\AerocamVcam.dll"
      Delete "$INSTDIR\resources\AerocamVcam.dll.old2"
      Rename "$INSTDIR\resources\AerocamVcam.dll" "$INSTDIR\resources\AerocamVcam.dll.old2"
    ${EndIf}
    Delete /REBOOTOK "$INSTDIR\resources\AerocamVcam.dll.old"
    Delete /REBOOTOK "$INSTDIR\resources\AerocamVcam.dll.old2"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Aerocam LAN" dir=in action=allow protocol=TCP localport=8443 profile=any'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebRTC"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Aerocam WebRTC" dir=in action=allow program="$INSTDIR\aerocam.exe" profile=any'
    ${EnableX64FSRedirection}
  ${Else}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Aerocam LAN" dir=in action=allow protocol=TCP localport=8443 profile=any'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebRTC"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Aerocam WebRTC" dir=in action=allow program="$INSTDIR\aerocam.exe" profile=any'
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebRTC"'
    ${EnableX64FSRedirection}
  ${Else}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebRTC"'
  ${EndIf}
  Delete /REBOOTOK "$INSTDIR\resources\AerocamVcam.dll.old"
  Delete /REBOOTOK "$INSTDIR\resources\AerocamVcam.dll.old2"
!macroend
