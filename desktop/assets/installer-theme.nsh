; Usar as cores da moldura e dos painéis do Malth Pro no assistente.
!define MUI_BGCOLOR "F4F6F8"
!define MUI_TEXTCOLOR "14181D"
!define MUI_CUSTOMFUNCTION_GUIINIT MalthInstallerTheme
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.MalthInstallerTheme

!macro MalthThemeFunction prefix
  Function ${prefix}MalthInstallerTheme
    SetCtlColors $mui.Header.Background "" "0E1012"
    SetCtlColors $mui.Header.Text "EEF0F2" "0E1012"
    SetCtlColors $mui.Header.SubText "D6DBE1" "0E1012"
    SetCtlColors $mui.Branding.Background /BRANDING "" "D6DBE1"
    SetCtlColors $mui.Branding.Text /BRANDING "515B66" "D6DBE1"
  FunctionEnd
!macroend

!macro customHeader
  !insertmacro MalthThemeFunction ""
  !ifdef BUILD_UNINSTALLER
    !insertmacro MalthThemeFunction un.
  !endif
!macroend
