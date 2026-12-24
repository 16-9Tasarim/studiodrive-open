; Sağ tık menüsü: dosya ve klasörlerde "StudioDrive'a yükle" (yalnız bu kullanıcı için, HKCU).
!macro customInstall
  WriteRegStr HKCU "Software\Classes\*\shell\StudioDriveUpload" "MUIVerb" "StudioDrive'a yükle"
  WriteRegStr HKCU "Software\Classes\*\shell\StudioDriveUpload" "Icon" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  WriteRegStr HKCU "Software\Classes\*\shell\StudioDriveUpload\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--upload=%1"'
  WriteRegStr HKCU "Software\Classes\Directory\shell\StudioDriveUpload" "MUIVerb" "StudioDrive'a yükle"
  WriteRegStr HKCU "Software\Classes\Directory\shell\StudioDriveUpload" "Icon" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  WriteRegStr HKCU "Software\Classes\Directory\shell\StudioDriveUpload\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--upload=%1"'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\*\shell\StudioDriveUpload"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\StudioDriveUpload"
!macroend
