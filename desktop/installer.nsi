Unicode true
!include "MUI2.nsh"
Name "UG Online Produce Store"
OutFile "..\release\LedgerSheet-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\LedgerSheet"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "..\release\icon.ico"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LedgerSheet"
!define MUI_FINISHPAGE_RUN "$INSTDIR\LedgerSheet.exe"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section
  nsExec::Exec 'taskkill /F /IM LedgerSheet.exe'
  SetOutPath "$INSTDIR"
  File "..\release\LedgerSheet.exe"
  File "..\release\icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  Delete "$DESKTOP\LedgerSheet.lnk"
  Delete "$SMPROGRAMS\LedgerSheet.lnk"
  CreateShortcut "$DESKTOP\UG Online Produce Store.lnk" "$INSTDIR\LedgerSheet.exe" "" "$INSTDIR\icon.ico"
  CreateShortcut "$SMPROGRAMS\UG Online Produce Store.lnk" "$INSTDIR\LedgerSheet.exe" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "UG Online Produce Store"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "1.0"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\UG Online Produce Store.lnk"
  Delete "$SMPROGRAMS\UG Online Produce Store.lnk"
  Delete "$DESKTOP\LedgerSheet.lnk"
  Delete "$SMPROGRAMS\LedgerSheet.lnk"
  ; Saved business data stays in AppData\Local\LedgerSheet.
  nsExec::Exec 'taskkill /F /IM LedgerSheet.exe'
  Delete "$INSTDIR\LedgerSheet.exe"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
