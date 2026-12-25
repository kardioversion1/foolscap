Unicode true
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!include "MUI2.nsh"
Name "Foolscap"
OutFile "..\dist\Foolscap Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Foolscap"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Foolscap"
VIAddVersionKey "FileDescription" "Foolscap Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "kardioversion1"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\Foolscap"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Foolscap.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!macro Closed
  retry:
  ClearErrors
  Delete "$INSTDIR\Foolscap.exe"
  IfErrors 0 closed
  MessageBox MB_RETRYCANCEL "Foolscap is open. Close it, then press Retry." IDRETRY retry
  Abort
  closed:
!macroend
!macro Assoc EXT
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "Foolscap.md" ""
  WriteRegStr HKCU "Software\Foolscap\Capabilities\FileAssociations" ".${EXT}" "Foolscap.md"
!macroend
Section
  !insertmacro Closed
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "..\dist\Foolscap-win32-x64\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Foolscap.lnk" "$INSTDIR\Foolscap.exe"
  CreateShortcut "$DESKTOP\Foolscap.lnk" "$INSTDIR\Foolscap.exe"
  WriteRegStr HKCU "Software\Classes\Foolscap.md" "" "Markdown document"
  WriteRegStr HKCU "Software\Classes\Foolscap.md\DefaultIcon" "" "$INSTDIR\Foolscap.exe,0"
  WriteRegStr HKCU "Software\Classes\Foolscap.md\shell\open\command" "" '"$INSTDIR\Foolscap.exe" "%1"'
  !insertmacro Assoc "md"
  !insertmacro Assoc "markdown"
  !insertmacro Assoc "mdown"
  !insertmacro Assoc "mkd"
  WriteRegStr HKCU "Software\Foolscap\Capabilities" "ApplicationName" "Foolscap"
  WriteRegStr HKCU "Software\Foolscap\Capabilities" "ApplicationDescription" "Markdown reader and editor"
  WriteRegStr HKCU "Software\RegisteredApplications" "Foolscap" "Software\Foolscap\Capabilities"
  WriteRegStr HKCU "${UN}" "DisplayName" "Foolscap"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\Foolscap.exe"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
Section "Uninstall"
  !insertmacro Closed
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\Foolscap.lnk"
  Delete "$DESKTOP\Foolscap.lnk"
  DeleteRegKey HKCU "Software\Classes\Foolscap.md"
  DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "Foolscap.md"
  DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "Foolscap.md"
  DeleteRegValue HKCU "Software\Classes\.mdown\OpenWithProgids" "Foolscap.md"
  DeleteRegValue HKCU "Software\Classes\.mkd\OpenWithProgids" "Foolscap.md"
  DeleteRegKey HKCU "Software\Foolscap"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Foolscap"
  DeleteRegKey HKCU "${UN}"
SectionEnd
