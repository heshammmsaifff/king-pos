; NSIS installer hooks for the nu POS (Tauri).
; Opens inbound TCP 8080 on the Windows Firewall so the Captain mobile app can
; reach the local LAN server. Runs elevated because the installer is perMachine.

!macro NSIS_HOOK_POSTINSTALL
  ; Remove any previous rule with the same name first so repeated installs /
  ; upgrades don't stack duplicate rules, then (re)add it.
  nsExec::Exec 'netsh advfirewall firewall delete rule name="nu POS 8080"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="nu POS 8080" dir=in action=allow protocol=TCP localport=8080'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Clean up the firewall rule when the app is uninstalled.
  nsExec::Exec 'netsh advfirewall firewall delete rule name="nu POS 8080"'
!macroend
