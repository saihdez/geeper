#!/usr/bin/env bash
# Instala Geeper en Linux como una app más: queda en el menú de aplicaciones, con su icono, y se actualiza sola.
# Sin sudo: todo va a tu carpeta personal (~/.local). Se puede repetir para actualizar o reparar.
#
#   bash instalar-linux.sh                    baja el último build y lo instala
#   bash instalar-linux.sh ruta/Geeper.AppImage   instala un AppImage que ya tienes
#   bash instalar-linux.sh --quitar           quita la app (tus proyectos en Documentos/Geeper no se tocan)
set -euo pipefail

URL="https://github.com/saihdez/geeper/releases/download/integracion/Geeper-instalar-linux-x64.AppImage"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}"
CARPETA="$DEST/geeper"
APPIMAGE="$CARPETA/Geeper.AppImage"
ATAJO="$DEST/applications/geeper.desktop"
ICONO="$DEST/icons/hicolor/512x512/apps/geeper.png"

if [ "${1:-}" = "--quitar" ]; then
  rm -f "$APPIMAGE" "$ATAJO" "$ICONO"
  rmdir "$CARPETA" 2>/dev/null || true
  command -v update-desktop-database >/dev/null && update-desktop-database "$DEST/applications" 2>/dev/null || true
  echo "Geeper quitado. Tus proyectos (Documentos/Geeper) y las herramientas (~/.local/share/geeper/herramientas) siguen ahí."
  exit 0
fi

if [ "$(uname -m)" != "x86_64" ]; then
  echo "Este instalador es para equipos de 64 bits Intel/AMD (x86_64). Tu equipo es $(uname -m)." >&2
  exit 1
fi

mkdir -p "$CARPETA" "$DEST/applications" "$(dirname "$ICONO")"

if [ -n "${1:-}" ]; then
  cp "$1" "$APPIMAGE.nuevo"
else
  echo "Bajando Geeper…"
  curl -fL --progress-bar -o "$APPIMAGE.nuevo" "$URL"
fi
chmod +x "$APPIMAGE.nuevo"
mv -f "$APPIMAGE.nuevo" "$APPIMAGE"

# El icono sale del propio AppImage (se extrae sin ejecutarlo, no hace falta FUSE).
tmp="$(mktemp -d)"
(
  cd "$tmp"
  # El icono de la raíz es un enlace a esta ruta: hay que pedir la real.
  "$APPIMAGE" --appimage-extract 'usr/share/icons/hicolor/*/apps/geeper.png' >/dev/null 2>&1 || true
  cp -L "$(find squashfs-root -name geeper.png -type f | head -1)" "$ICONO" 2>/dev/null
) || echo "Aviso: no se pudo sacar el icono; Geeper abrirá igual, con el icono genérico."
rm -rf "$tmp"

# Los AppImage necesitan FUSE 2 para abrirse. Si falta, la app se abre extrayéndose a un lugar temporal
# (un poco más lento al arrancar) y se avisa cómo instalarlo.
EJECUTAR="\"$APPIMAGE\""
if ! ldconfig -p 2>/dev/null | grep -q 'libfuse.so.2'; then
  EJECUTAR="\"$APPIMAGE\" --appimage-extract-and-run"
  echo "Aviso: falta libfuse2, así que Geeper abrirá un poco más lento."
  echo "  Para arreglarlo (una vez, pide tu contraseña): sudo apt install libfuse2   (en Ubuntu 24.04: libfuse2t64)"
fi

cat > "$ATAJO" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Geeper
Comment=Estudio de video local
Exec=$EJECUTAR %U
Icon=$ICONO
Terminal=false
Categories=AudioVideo;Video;
Keywords=video;editor;subtitulos;clips;
StartupWMClass=Geeper
DESKTOP
chmod +x "$ATAJO"
command -v update-desktop-database >/dev/null && update-desktop-database "$DEST/applications" 2>/dev/null || true

echo
echo "Listo: busca «Geeper» en el menú de aplicaciones."
echo "La primera vez, entra en Sistema → «Preparar el estudio» (baja unos 3 GB: voz, transcripción y herramientas)."
