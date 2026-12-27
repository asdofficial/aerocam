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
  RMDir /r "$INSTDIR\data"
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$INSTDIR\aerocam.exe" --configure-firewall'
    ${EnableX64FSRedirection}
  ${Else}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$INSTDIR\aerocam.exe" --configure-firewall'
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebRTC"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebView2 WebRTC"'
    ${EnableX64FSRedirection}
  ${Else}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebRTC"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam WebView2 WebRTC"'
  ${EndIf}
  Delete /REBOOTOK "$INSTDIR\resources\AerocamVcam.dll.old"
  Delete /REBOOTOK "$INSTDIR\resources\AerocamVcam.dll.old2"
!macroend
