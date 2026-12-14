#!/usr/bin/env bash
# Pone en marcha «Cuéntanos» (docs/OPINIONES.md): lo que sólo puede hacer el dueño.
# Se puede correr las veces que quieras: cada paso pregunta antes y se puede saltar.
# No guarda ningún secreto: el token y el secreto se pegan sólo en Vercel.
#
#   bash scripts/opiniones/preparar.sh
set -euo pipefail

BUZON="${GEEPER_BUZON_REPO:-saihdez/geeper-buzon}"
PUBLICO="${GEEPER_REPO_PUBLICO:-saihdez/geeper}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"

negrita=$'\e[1m'; verde=$'\e[32m'; amarillo=$'\e[33m'; normal=$'\e[0m'
titulo() { printf '\n%s━━ %s ━━%s\n\n' "$negrita" "$1" "$normal"; }
ok() { printf '%s✓ %s%s\n' "$verde" "$1" "$normal"; }
ojo() { printf '%s! %s%s\n' "$amarillo" "$1" "$normal"; }
seguir() { read -r -p "Pulsa Enter cuando esté listo… " _; }
# ¿Hacer este paso? Enter = sí, «n» = saltar.
hacer() { local r; read -r -p "$1 [S/n] " r; [[ ! "$r" =~ ^[nN] ]]; }

command -v gh >/dev/null || { echo "Falta gh (GitHub CLI). Instálalo y corre «gh auth login»."; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Inicia sesión primero: gh auth login"; exit 1; }

cat <<EOF
${negrita}«Cuéntanos»: puesta en marcha${normal}

Buzón privado: ${BUZON}
Repo público:  ${PUBLICO}
(Para usar otros nombres: GEEPER_BUZON_REPO=… GEEPER_REPO_PUBLICO=… bash $0)

Son 5 pasos. Hasta que termines, la app guarda los mensajes de la gente y los envía después.
EOF

# ── 1. Repo privado y etiquetas ───────────────────────────────────────────────────────────────────
titulo "1 de 5 · El buzón privado y las etiquetas"
if gh repo view "$BUZON" --json visibility -q .visibility 2>/dev/null | grep -qx PRIVATE; then
  ok "$BUZON ya existe y es privado."
elif gh repo view "$BUZON" >/dev/null 2>&1; then
  ojo "$BUZON existe pero NO es privado. Hazlo privado en GitHub (Settings → Danger Zone) antes de seguir."
  exit 1
elif hacer "¿Creo el repo privado $BUZON?"; then
  gh repo create "$BUZON" --private --description "Buzón privado de «Cuéntanos» (Geeper). No publicar." --disable-wiki
  ok "Creado."
fi

etiqueta() { gh label create "$2" --repo "$1" --color "$3" --description "${4:-}" --force >/dev/null && printf '  %s\n' "$2"; }
if hacer "¿Creo o actualizo las etiquetas del buzón?"; then
  etiqueta "$BUZON" nuevo 0e8a16 "Recién llegado; lo ordena el triaje"
  etiqueta "$BUZON" para-revisar fbca04 "Espera a /opiniones revisar"
  etiqueta "$BUZON" revisar-a-mano d93f0b "kev no estaba seguro o falló"
  for t in error idea duda gusto voto uso; do etiqueta "$BUZON" "tipo:$t" c5def5; done
  for e in recibida en-lista hecha descartada; do etiqueta "$BUZON" "estado:$e" bfd4f2; done
  for c in error idea duda elogio ruido; do etiqueta "$BUZON" "clase:$c" d4c5f9; done
  for a in crear-video editar subtitulos voz clips avatares anuncios publicar instalar web juegos 3d otra; do etiqueta "$BUZON" "area:$a" f9d0c4; done
  for g in no-puedo-trabajar molesta detalle; do etiqueta "$BUZON" "gravedad:$g" e99695; done
  ok "Etiquetas del buzón listas (publico:N, version:x.y.z, uso:… y mes:… se crean solas al usarlas)."
fi
if hacer "¿Creo o actualizo las etiquetas del repo público $PUBLICO?"; then
  etiqueta "$PUBLICO" idea a2eeef "Pedido de la gente"
  etiqueta "$PUBLICO" aprobada 0e8a16 "El dueño quiere que se haga"
  etiqueta "$PUBLICO" lista-para-version 5319e7 "Hecha; se cierra al publicar la versión"
  for a in crear-video editar subtitulos voz clips avatares anuncios publicar instalar web juegos 3d otra; do etiqueta "$PUBLICO" "area:$a" f9d0c4; done
  ok "Etiquetas del público listas."
fi

# ── 2. Token ──────────────────────────────────────────────────────────────────────────────────────
titulo "2 de 5 · El token del relevo (sólo Issues del buzón)"
cat <<EOF
Abre https://github.com/settings/personal-access-tokens/new y crea un token «fine-grained»:

  • Nombre: geeper-buzon            • Vencimiento: 1 año (anota la fecha)
  • Repository access: Only select repositories → ${BUZON}  (sólo ése)
  • Permissions → Repository → Issues: Read and write   (nada más)

Copia el token y guárdalo en tu gestor de contraseñas. NO lo pegues aquí: va sólo en Vercel (paso 3).
EOF
seguir

# ── 3. Vercel ─────────────────────────────────────────────────────────────────────────────────────
titulo "3 de 5 · El proyecto de Vercel geeper-buzon"
SECRETO="$(openssl rand -base64 48 | tr -d '\n=' | tr '+/' '-_')"
cat <<EOF
En https://vercel.com/new importa el repo ${PUBLICO} como un proyecto NUEVO (no toques el de geeper.vercel.app):

  • Project Name: geeper-buzon       • Root Directory: buzon
  • Framework Preset: Other           • Build y Output: déjalos vacíos

Environment Variables (Production):

  BUZON_GITHUB_TOKEN = (el token del paso 2)
  BUZON_REPO         = ${BUZON}
  BUZON_SECRETO      = ${SECRETO}

(El secreto se acaba de generar y no se guarda en ningún lado: cópialo ahora. Si lo cambias después, los
mensajes ya enviados dejan de poder consultar su estado.)

Cuando termine el despliegue, la dirección tiene que ser https://geeper-buzon.vercel.app
Si Vercel le puso otro nombre, avisa a Claude para cambiar BUZON_POR_DEFECTO en src/lib/opiniones-envio.ts.

Ojo: no borres nunca ese proyecto sin antes publicar una versión de Geeper que apunte a otro relevo
(otro podría quedarse con el nombre y recibir lo que envían las apps viejas).
EOF
seguir
if hacer "¿Compruebo que el relevo responde?"; then
  codigo="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' https://geeper-buzon.vercel.app/api/opinion || true)"
  case "$codigo" in
    400) ok "Responde (400 a un pedido vacío, como debe). No se creó nada." ;;
    503) ojo "Responde 503: faltan las variables o el secreto tiene menos de 32 caracteres." ;;
    404) ojo "404: el relevo todavía no está publicado (sale con el push a main, paso 4)." ;;
    *) ojo "Respondió $codigo. Revisa el despliegue en Vercel." ;;
  esac
fi

# ── 4. Publicar ───────────────────────────────────────────────────────────────────────────────────
titulo "4 de 5 · Publicar"
cat <<EOF
El relevo se despliega con el push a main del repo público (el mismo que publica Geeper).
Cuando pidas publicar una versión, Claude lo hace siguiendo docs/EN-VIVO.md. Hasta entonces las apps guardan
los mensajes y los envían solas cuando el relevo exista.
EOF
seguir

# ── 5. Temporizador ───────────────────────────────────────────────────────────────────────────────
titulo "5 de 5 · El triaje diario"
echo "Ordena el buzón cada día a las 04:30 con kev (CPU, prioridad baja). No publica nada solo."
if hacer "¿Instalo y prendo el temporizador geeper-opiniones?"; then
  mkdir -p "$HOME/.config/systemd/user"
  cp "$RAIZ/scripts/opiniones/systemd/geeper-opiniones.service" "$RAIZ/scripts/opiniones/systemd/geeper-opiniones.timer" "$HOME/.config/systemd/user/"
  systemctl --user daemon-reload
  systemctl --user enable --now geeper-opiniones.timer
  ok "Prendido. Próxima vuelta: $(systemctl --user list-timers geeper-opiniones.timer --no-legend | awk '{print $1, $2, $3}')"
  echo "Resumen de cada vuelta: ~/.local/share/geeper/opiniones/ultimo.md · Apagar: systemctl --user disable --now geeper-opiniones.timer"
fi

titulo "Listo"
cat <<EOF
Cada semana, en Claude Code: /opiniones revisar   (propone; nada se publica sin tu «sí»)
Cuando quieras:                /opiniones hacer   (implementa lo que marcaste «aprobada»)
Al publicar una versión:       paso 4 de docs/EN-VIVO.md (cerrar-version.ts)
EOF
