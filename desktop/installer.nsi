; Fallback installer for building on a machine without Windows. GitHub builds use electron-builder.
Unicode true
!include "MUI2.nsh"
Name "LedgerSheet"
OutFile "..\release\LedgerSheet-Setup-1.0.0.exe"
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
  SetOutPath "$INSTDIR\app"
  File /r "..\release\win-unpacked\*.*"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\LedgerSheet.lnk" "$INSTDIR\app\LedgerSheet.exe"
  CreateShortcut "$SMPROGRAMS\LedgerSheet.lnk" "$INSTDIR\app\LedgerSheet.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "LedgerSheet"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\LedgerSheet.lnk"
  Delete "$SMPROGRAMS\LedgerSheet.lnk"
  ; Only the program folder is removed; saved business data stays in AppData\Roaming.
  RMDir /r "$INSTDIR\app"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
