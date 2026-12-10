#!/usr/bin/env bash
# Rehace los videos de muestra de las plantillas de Escenas 3D (py/blender/previas/<plantilla>.mp4), los que
# se ven en el paso 1. En CPU y con prioridad baja (no usa la tarjeta): 480×270, 5 s, unos minutos cada uno.
# Uso: scripts/previas-escenas3d.sh [plantilla...]   (por defecto, todas)
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
BLENDER="${GEEPER_BLENDER:-$HOME/dev/video-tools/blender/actual/blender}"
HDRI="${GEEPER_HDRI:-$HOME/dev/video-tools/blender/hdri/studio_small_09_1k.hdr}"
M="$REPO/py/blender/muestras"
SAL="$REPO/py/blender/previas"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
# Personajes: una voz de muestra (sólo se usa su ritmo para la boca: las muestras van sin sonido) y Rhubarb.
VOZ="${GEEPER_VOZ_MUESTRA:-$HOME/dev/video-tools/pruebas/tts-es.wav}"
RHUBARB="${GEEPER_RHUBARB:-$HOME/dev/video-tools/rhubarb/actual/rhubarb}"
boca() {
  ffmpeg -hide_banner -loglevel error -y -i "$VOZ" -ac 1 -ar 16000 "$TMP/voz.wav"
  "$RHUBARB" -q -r phonetic -f json -o "$TMP/boca.json" "$TMP/voz.wav"
  python3 -c 'import json,sys; print(json.dumps(json.load(open(sys.argv[1]))["mouthCues"]))' "$TMP/boca.json"
}
# Objetos: la forma la arma Sculta con el código de Geeper (objetos3d.ts) y Blender la dibuja.
glb() { # glb <objeto> <principal> <acento> → ruta del GLB
  (cd "$REPO" && pnpm -s exec tsx -e "import('./src/lib/sculta.ts').then(async (m) => console.log(await m.armarObjeto('$1', { principal: '$2', acento: '$3' }, '$TMP/glb-$1', { log: () => {} })))") | tail -1
}
# Pantalla: una app de mentira (bloques de color), quieta o como video que se desplaza.
app() { # app <ancho> <alto> <salida.png>
  local w=$1 h=$2
  ffmpeg -hide_banner -loglevel error -y -f lavfi -i "color=c=0xf7f5f0:s=${w}x${h}" -frames:v 1 -vf "drawbox=0:0:$w:$((h/8)):0x0f8b8d:fill,drawbox=$((w/12)):$((h/24)):$((w/2)):$((h/32)):white:fill,drawbox=$((w/12)):$((h*3/16)):$((w*5/6)):$((h/4)):0xec9a29:fill,drawbox=$((w/12)):$((h*15/32)):$((w*2/5)):$((h/5)):0x143642:fill,drawbox=$((w*31/60)):$((h*15/32)):$((w*2/5)):$((h/5)):0xa8dadc:fill,drawbox=$((w/12)):$((h*23/32)):$((w*5/6)):$((h/24)):0xcfcac0:fill,drawbox=$((w/12)):$((h*25/32)):$((w*2/3)):$((h/24)):0xcfcac0:fill,drawbox=$((w/6)):$((h*7/8)):$((w*2/3)):$((h/14)):0xe63946:fill" "$3"
}
OBJETOS=(taza botella trofeo moneda letrero estrella corazon engranaje)
plantillas=("$@"); [ ${#plantillas[@]} -gt 0 ] || plantillas=(texto personaje datos logo producto objeto fondo caja capas pantalla datos-pilas domino torre frasco personaje-bolita personaje-robot personaje-mapache aspecto-normal aspecto-retro "${OBJETOS[@]/#/objeto-}")
for pl in "${plantillas[@]}"; do
  case "$pl" in
    texto)    extra='"texto":"¡Oferta del día!","movimiento":"entra","colores":{"fondo":"#14213d","fondo2":"#05070d","principal":"#fca311","acento":"#ffffff"}' ;;
    logo)     extra="\"logo\":\"$M/logo.svg\",\"estilo\":\"brillante\",\"colores\":{\"fondo\":\"#f4f4f4\",\"fondo2\":\"#d9dde3\",\"principal\":\"#111111\",\"acento\":\"#e63946\"}" ;;
    producto) extra="\"imagen\":\"$M/frasco.png\",\"texto\":\"\$29.99\",\"colores\":{\"fondo\":\"#fff1f3\",\"fondo2\":\"#ffd6e0\",\"principal\":\"#ff8fab\",\"acento\":\"#6c63ff\"}" ;;
    fondo)    extra='"estilo_fondo":"burbujas","colores":{"fondo":"#1a0b2e","fondo2":"#05010a","principal":"#ff2e88","acento":"#2ef2ff"}' ;;
    personaje) extra="\"personaje\":\"bolita\",\"boca\":$(boca),\"audio\":\"$TMP/voz.wav\",\"colores\":{\"fondo\":\"#e9f5f2\",\"fondo2\":\"#b9e4dc\",\"principal\":\"#ff8fab\",\"acento\":\"#6c63ff\"}" ;;
    personaje-bolita|personaje-robot|personaje-mapache)
      # Miniatura del personaje (una imagen vertical): py/blender/previas/<nombre>.jpg.
      tipo="${pl#personaje-}"
      case "$tipo" in bolita) color="#ff8fab" ;; robot) color="#8d99ae" ;; *) color="#9aa0a8" ;; esac
      echo "{\"plantilla\":\"personaje\",\"personaje\":\"$tipo\",\"boca\":$(boca),\"audio\":\"$TMP/voz.wav\",\"colores\":{\"fondo\":\"#e9f5f2\",\"fondo2\":\"#b9e4dc\",\"principal\":\"$color\",\"acento\":\"#6c63ff\"},\"formato\":\"9:16\",\"duracion\":3,\"calidad\":\"rapida\",\"muestras\":24,\"escala\":22,\"salida\":\"imagen\",\"cuadro_imagen\":40,\"dispositivo\":\"cpu\",\"hdri\":\"$HDRI\",\"cuadros\":\"$TMP/$pl\"}" > "$TMP/$pl.json"
      echo "== $pl"
      nice -n 15 "$BLENDER" -b --factory-startup --python "$REPO/py/blender/escena3d.py" -- "$TMP/$pl.json" | grep -E "GEEPER_(ERROR|LISTO)" || true
      ffmpeg -hide_banner -loglevel error -y -i "$TMP/$pl/"c_*.png -q:v 4 "$SAL/$pl.jpg"
      ls -la "$SAL/$pl.jpg"
      continue ;;
    aspecto-*)
      # Miniatura de «Aspecto» (la mascota con cada uno): py/blender/previas/aspecto-<id>.jpg.
      a="${pl#aspecto-}"
      echo "{\"plantilla\":\"personaje\",\"personaje\":\"bolita\",\"acabado\":\"$a\",\"boca\":$(boca),\"audio\":\"$TMP/voz.wav\",\"colores\":{\"fondo\":\"#e9f5f2\",\"fondo2\":\"#b9e4dc\",\"principal\":\"#ff8fab\",\"acento\":\"#6c63ff\"},\"formato\":\"1:1\",\"duracion\":3,\"calidad\":\"rapida\",\"muestras\":24,\"escala\":25,\"salida\":\"imagen\",\"cuadro_imagen\":40,\"dispositivo\":\"cpu\",\"hdri\":\"$HDRI\",\"cuadros\":\"$TMP/$pl\"}" > "$TMP/$pl.json"
      echo "== $pl"
      nice -n 15 "$BLENDER" -b --factory-startup --python "$REPO/py/blender/escena3d.py" -- "$TMP/$pl.json" | grep -E "GEEPER_(ERROR|LISTO)" || true
      # Recorte al centro (la mascota) y, en juego antiguo, el mismo paso que hace escenas3d.ts.
      f="crop=iw*0.6:ih*0.45:iw*0.2:ih*0.38"
      [ "$a" = retro ] && f="split[p][q];[p]palettegen=max_colors=48[pal];[q][pal]paletteuse=dither=bayer:bayer_scale=3,$f,scale=iw*2:ih*2:flags=neighbor" || f="$f,scale=iw*2:ih*2:flags=lanczos"
      ffmpeg -hide_banner -loglevel error -y -i "$TMP/$pl/"c_*.png -filter_complex "$f" -q:v 4 "$SAL/$pl.jpg"
      ls -la "$SAL/$pl.jpg"
      continue ;;
    objeto)   extra="\"objeto\":\"trofeo\",\"modelo\":\"$(glb trofeo '#d4a017' '#1f2937')\",\"texto\":\"¡Campeón!\",\"colores\":{\"fondo\":\"#14213d\",\"fondo2\":\"#05070d\",\"principal\":\"#d4a017\",\"acento\":\"#1f2937\"}" ;;
    objeto-*)
      # Miniatura del objeto (cuadrada) para elegirlo: py/blender/previas/objeto-<id>.jpg.
      o="${pl#objeto-}"
      case "$o" in
        taza) c="#e63946 #ffffff" ;; botella) c="#16a34a #facc15" ;; trofeo) c="#d4a017 #1f2937" ;; moneda) c="#d4a017 #7c4a1e" ;;
        letrero) c="#1d4ed8 #ffffff" ;; estrella) c="#facc15 #ffffff" ;; corazon) c="#e11d48 #ffffff" ;; engranaje) c="#9ca3af #f97316" ;;
        *) echo "No conozco el objeto $o" >&2; exit 64 ;;
      esac
      read -r cp ca <<<"$c"
      tx=$(case "$o" in moneda) echo "10" ;; letrero) echo "¡Hola!" ;; trofeo) echo "Nº 1" ;; esac)
      echo "{\"plantilla\":\"objeto\",\"objeto\":\"$o\",\"modelo\":\"$(glb "$o" "$cp" "$ca")\",\"texto\":\"$tx\",\"estilo\":\"brillante\",\"colores\":{\"fondo\":\"#e9f5f2\",\"fondo2\":\"#b9e4dc\",\"principal\":\"$cp\",\"acento\":\"$ca\"},\"formato\":\"1:1\",\"duracion\":3,\"calidad\":\"rapida\",\"muestras\":24,\"escala\":25,\"salida\":\"imagen\",\"dispositivo\":\"cpu\",\"hdri\":\"$HDRI\",\"cuadros\":\"$TMP/$pl\"}" > "$TMP/$pl.json"
      echo "== $pl"
      nice -n 15 "$BLENDER" -b --factory-startup --python "$REPO/py/blender/escena3d.py" -- "$TMP/$pl.json" | grep -E "GEEPER_(ERROR|LISTO)" || true
      ffmpeg -hide_banner -loglevel error -y -i "$TMP/$pl/"c_*.png -q:v 4 "$SAL/$pl.jpg"
      ls -la "$SAL/$pl.jpg"
      continue ;;
    datos)    extra='"tipo_datos":"barras","texto":"Ventas por mes","datos":[{"etiqueta":"Enero","valor":120},{"etiqueta":"Febrero","valor":340},{"etiqueta":"Marzo","valor":260},{"etiqueta":"Abril","valor":510}],"unidad":"","colores":{"fondo":"#e9f5f2","fondo2":"#b9e4dc","principal":"#0f8b8d","acento":"#ec9a29"}' ;;
    # «datos-monedas», «pantalla-portatil» y «pantalla-reloj» son para mirar a mano (no van al repo).
    datos-monedas|datos-pilas)
      pieza=billetes; [ "$pl" = datos-monedas ] && pieza=monedas
      extra="\"tipo_datos\":\"pilas\",\"pila\":\"$pieza\",\"por_pieza\":2500,\"texto\":\"Ahorro por año\",\"datos\":[{\"etiqueta\":\"Año 1\",\"valor\":12000},{\"etiqueta\":\"Año 2\",\"valor\":27500},{\"etiqueta\":\"Año 3\",\"valor\":51000}],\"unidad\":\"\$\",\"colores\":{\"fondo\":\"#e9f5f2\",\"fondo2\":\"#b9e4dc\",\"principal\":\"#0f8b8d\",\"acento\":\"#ec9a29\"}" ;;
    pantalla|pantalla-reloj) app 780 1590 "$TMP/app.png"; ap=telefono; [ "$pl" = pantalla-reloj ] && ap=reloj
      extra="\"imagen\":\"$TMP/app.png\",\"aparato\":\"$ap\",\"texto\":\"Pide en 1 minuto\",\"colores\":{\"fondo\":\"#14213d\",\"fondo2\":\"#05070d\",\"principal\":\"#8d99ae\",\"acento\":\"#ffffff\"}" ;;
    pantalla-portatil) app 1440 1600 "$TMP/alta.png"
      ffmpeg -hide_banner -loglevel error -y -loop 1 -framerate 30 -i "$TMP/alta.png" -t 3 -vf "crop=1440:900:0:'min(700,t*260)'" -c:v libx264 -pix_fmt yuv420p "$TMP/app.mp4"
      extra="\"imagen\":\"$TMP/app.mp4\",\"aparato\":\"portatil\",\"texto\":\"Tu página nueva\",\"colores\":{\"fondo\":\"#e9f5f2\",\"fondo2\":\"#b9e4dc\",\"principal\":\"#8d99ae\",\"acento\":\"#14213d\"}" ;;
    domino)   extra='"texto":"Ya abrimos","colores":{"fondo":"#14213d","fondo2":"#05070d","principal":"#fca311","acento":"#ffffff"}' ;;
    torre)    extra='"texto":"¡Precios por el suelo!","colores":{"fondo":"#e9f5f2","fondo2":"#b9e4dc","principal":"#0f8b8d","acento":"#ec9a29"}' ;;
    frasco)   extra='"porcentaje":72,"texto":"ya está vendido","colores":{"fondo":"#fff1f3","fondo2":"#ffd6e0","principal":"#e63946","acento":"#14213d"}' ;;
    fondo-atardecer) extra='"estilo_fondo":"atardecer","colores":{"fondo":"#2a0a4a","fondo2":"#0b0220","principal":"#ffd166","acento":"#ff2e88"}' ;;
    caja)     extra='"texto":"¡Nuevo!","colores":{"fondo":"#2b0a0a","fondo2":"#000000","principal":"#ff4d00","acento":"#ffd166"}' ;;
    capas)    extra='"texto":"Hamburguesa","capas":[{"nombre":"Pan","color":"#e8b04b"},{"nombre":"Queso","color":"#ffd166"},{"nombre":"Carne","color":"#7a4a2b"},{"nombre":"Lechuga","color":"#6fae4f"}],"colores":{"fondo":"#14213d","fondo2":"#05070d","principal":"#fca311","acento":"#ffffff"}' ;;
    *) echo "No conozco la plantilla $pl" >&2; exit 64 ;;
  esac
  plantilla="$pl"; case "$pl" in datos-*) plantilla=datos ;; fondo-*) plantilla=fondo ;; pantalla-*) plantilla=pantalla ;; esac
  echo "{\"plantilla\":\"$plantilla\",$extra,\"estilo\":\"brillante\",\"formato\":\"16:9\",\"duracion\":5,\"calidad\":\"rapida\",\"muestras\":16,\"escala\":25,\"dispositivo\":\"cpu\",\"hdri\":\"$HDRI\",\"cuadros\":\"$TMP/$pl\"}" > "$TMP/$pl.json"
  echo "== $pl"
  nice -n 15 "$BLENDER" -b --factory-startup --python "$REPO/py/blender/escena3d.py" -- "$TMP/$pl.json" | grep -E "GEEPER_(ERROR|LISTO)" || true
  ffmpeg -hide_banner -loglevel error -y -framerate 30 -start_number 1 -i "$TMP/$pl/c_%04d.png" -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart -an "$SAL/$pl.mp4"
  ls -la "$SAL/$pl.mp4"
done
