#!/usr/bin/env bash
# «Geeper en vivo» (docs/EN-VIVO.md): corre Geeper desde este repo y abre su ventana.
#   en-vivo.sh          lo enciende (si ya está encendido, sólo abre la ventana)
#   en-vivo.sh parar    lo apaga
set -u
export PATH="$(ls -d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -1):$HOME/.local/bin:$PATH"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
CARPETA="$HOME/.local/share/geeper"
FICHA="$CARPETA/en-vivo-3300.pid"
REGISTRO="$CARPETA/en-vivo.log"
URL="http://localhost:3300"

vivo() { [ -f "$FICHA" ] && kill -0 "$(cat "$FICHA")" 2>/dev/null; }
ventana() {
  local edge="/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
  if [ -x "$edge" ]; then "$edge" --app="$URL" >/dev/null 2>&1 &
  elif command -v xdg-open >/dev/null; then xdg-open "$URL" >/dev/null 2>&1 &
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
