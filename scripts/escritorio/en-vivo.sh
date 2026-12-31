#!/usr/bin/env bash
# «Geeper en vivo» (docs/EN-VIVO.md): corre Geeper desde este repo y abre su ventana.
#   en-vivo.sh          lo enciende (si ya está encendido, sólo abre la ventana)
#   en-vivo.sh parar    lo apaga
#   en-vivo.sh abrir /media/<app>   lo enciende si hace falta y abre esa app en otra ventana (accesos directos de Apps)
#   en-vivo.sh acceso   en Mac: pone «Geeper en vivo» en Aplicaciones y en el escritorio
set -u
export PATH="$(ls -d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -1):$HOME/.local/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
MAC=""; [ "$(uname)" = Darwin ] && MAC=1
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
CARPETA="$HOME/.local/share/geeper"
FICHA="$CARPETA/en-vivo-3300.pid"
REGISTRO="$CARPETA/en-vivo.log"
URL="http://localhost:3300"
RUTA=""
if [ "${1:-}" = "abrir" ] && [[ "${2:-}" =~ ^/media/[a-z0-9-]+$ ]]; then RUTA="$2"; fi

vivo() { [ -f "$FICHA" ] && kill -0 "$(cat "$FICHA")" 2>/dev/null; }
# Edge reabre la ventana minimizada si así se cerró: por eso, si ya hay una, se trae al frente,
# y si no, se abre y luego se trae al frente.
traer() {
  command -v powershell.exe >/dev/null || return 1
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(wslpath -w "$REPO/scripts/escritorio/traer-ventana.ps1")" >/dev/null 2>&1
}
# En Mac: una ventana sin barra de direcciones (Chrome) o, si no está, el navegador de siempre.
ventana_mac() {
  if [ -d "/Applications/Google Chrome.app" ]; then open -na "Google Chrome" --args --app="$URL$RUTA"; else open "$URL$RUTA"; fi
}
avisar() { osascript -e 'on run argv' -e 'display dialog (item 1 of argv) with title "Geeper en vivo" buttons {"Entendido"} default button 1' -e 'end run' "$1" >/dev/null 2>&1; }
ocupado() { /usr/sbin/lsof -nP -iTCP:3300 -sTCP:LISTEN >/dev/null 2>&1; }
# Los dos Geeper usan los mismos proyectos: se cierra la app antes, si la persona quiere.
cerrar_app() {
  ocupado || return 0
  local app; app="$(pgrep -f '^/Applications/Geeper.app/Contents/MacOS/Geeper$' | head -1)"
  if [ -z "$app" ]; then avisar "Otro programa está usando el lugar de Geeper (puede ser «Geeper en la PC»). Ciérralo y vuelve a intentar."; return 1; fi
  osascript -e 'display dialog "Geeper está abierto. Para ver los cambios en vivo hay que cerrarlo. Si está creando algo, espera a que termine." with title "Geeper en vivo" buttons {"Cancelar", "Cerrar y abrir en vivo"} default button 2 cancel button 1' >/dev/null 2>&1 || return 1
  kill -TERM "$app"
  for _ in $(seq 1 40); do ocupado || return 0; sleep 0.5; done
  avisar "Geeper no terminó de cerrarse. Ciérralo y vuelve a intentar."; return 1
}
# Un acceso con su icono, que enciende el modo en vivo de esta carpeta.
acceso_mac() {
  local app="$HOME/Applications/Geeper en vivo.app" icono="/Applications/Geeper.app/Contents/Resources/icon.icns"
  mkdir -p "$HOME/Applications"; rm -rf "$HOME/Applications/Geeper en vivo.app"
  osacompile -o "$app" -e "do shell script \"nohup \" & quoted form of \"$REPO/scripts/escritorio/en-vivo.sh\" & \" >/dev/null 2>&1 &\"" || return 1
  # Sin Assets.car, macOS usa el .icns.
  if [ -f "$icono" ]; then cp "$icono" "$app/Contents/Resources/applet.icns"; rm -f "$app/Contents/Resources/Assets.car"; plutil -remove CFBundleIconName "$app/Contents/Info.plist" 2>/dev/null; fi
  codesign --force --sign - "$app" 2>/dev/null
  [ -e "$HOME/Desktop/Geeper en vivo" ] || ln -s "$app" "$HOME/Desktop/Geeper en vivo"
  echo "Listo: «Geeper en vivo» está en Aplicaciones y en el escritorio."
}
ventana() {
  if [ -n "$MAC" ]; then ventana_mac; return 0; fi
  local edge="/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
  if [ -x "$edge" ]; then
    [ -n "$RUTA" ] && { (cd /mnt/c && "$edge" --app="$URL$RUTA" >/dev/null 2>&1); return 0; }
    traer && return 0
    (cd /mnt/c && "$edge" --app="$URL" >/dev/null 2>&1)
    for _ in 1 2 3 4 5 6 7 8 9 10; do sleep 1; traer && break; done
  elif command -v xdg-open >/dev/null; then xdg-open "$URL$RUTA" >/dev/null 2>&1 &
  fi
}

if [ "${1:-}" = "parar" ]; then
  vivo || { echo "Geeper en vivo no está encendido."; exit 0; }
  kill -INT "$(cat "$FICHA")"
  for _ in $(seq 1 40); do vivo || break; sleep 0.5; done
  echo "Geeper en vivo apagado."
  exit 0
fi

if [ "${1:-}" = "acceso" ]; then
  [ -n "$MAC" ] || { echo "Este acceso es sólo para Mac."; exit 1; }
  acceso_mac; exit $?
fi

mkdir -p "$CARPETA"
if vivo; then ventana; exit 0; fi
if [ -n "$MAC" ]; then cerrar_app || exit 1; fi
# La ventana se abre cuando la web ya responde (la primera vez tarda en compilar).
( for _ in $(seq 1 180); do curl -fs -o /dev/null --max-time 120 "$URL" && { ventana; break; }; sleep 1; done ) &
cd "$REPO" && exec pnpm tsx scripts/en-vivo.ts >"$REGISTRO" 2>&1
