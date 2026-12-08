; electron-builder lo incluye solo (está en buildResources) en el instalador y el desinstalador de Windows.
;
; Las versiones hasta 2026-12 guardaban la caché de páginas de Next dentro de la carpeta instalada, con
; rutas de más de 260 caracteres. El desinstalador de NSIS no puede borrarlas y el instalador nuevo se
; corta con «Fallo al desinstalar archivos antiguos de la aplicación: 2». Antes de desinstalar la versión
; vieja se borran esas cachés con el prefijo \\?\, que sí acepta rutas largas. Son cachés: se rehacen solas.

!macro geeperBorrarCaches
  ${if} ${FileExists} "$INSTDIR\resources\app\standalone\.next-escritorio\*.*"
    nsExec::Exec '"$SYSDIR\cmd.exe" /d /c rd /s /q "\\?\$INSTDIR\resources\app\standalone\.next-escritorio\server\route-cache"'
    Pop $0
    nsExec::Exec '"$SYSDIR\cmd.exe" /d /c rd /s /q "\\?\$INSTDIR\resources\app\standalone\.next-escritorio\cache"'
    Pop $0
  ${endif}
!macroend

!macro customInit
  !insertmacro geeperBorrarCaches
!macroend

!macro customUnInit
  !insertmacro geeperBorrarCaches
!macroend
