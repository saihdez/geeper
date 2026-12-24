#!/usr/bin/env bash
# «Geeper en vivo» (docs/EN-VIVO.md): corre Geeper desde este repo y abre su ventana.
#   en-vivo.sh          lo enciende (si ya está encendido, sólo abre la ventana)
#   en-vivo.sh parar    lo apaga
#   en-vivo.sh abrir /media/<app>   lo enciende si hace falta y abre esa app en otra ventana (accesos directos de Apps)
set -u
export PATH="$(ls -d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -1):$HOME/.local/bin:$PATH"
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
ventana() {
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

mkdir -p "$CARPETA"
if vivo; then ventana; exit 0; fi
# La ventana se abre cuando la web ya responde (la primera vez tarda en compilar).
( for _ in $(seq 1 180); do curl -fs -o /dev/null --max-time 120 "$URL" && { ventana; break; }; sleep 1; done ) &
cd "$REPO" && exec pnpm tsx scripts/en-vivo.ts >"$REGISTRO" 2>&1
