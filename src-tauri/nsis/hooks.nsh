!macro NSIS_HOOK_POSTINSTALL
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Aerocam LAN" dir=in action=allow protocol=TCP localport=8443'
    ${EnableX64FSRedirection}
  ${Else}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Aerocam LAN" dir=in action=allow protocol=TCP localport=8443'
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
    ${EnableX64FSRedirection}
  ${Else}
    nsExec::ExecToLog '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\resources\AerocamVcam.dll"'
    nsExec::ExecToLog '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Aerocam LAN"'
  ${EndIf}
!macroend
