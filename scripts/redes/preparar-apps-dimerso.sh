#!/usr/bin/env bash
# Deja listas las apps de Dimerso para que cualquiera conecte YouTube, TikTok, Instagram y Facebook con un clic
# (puente de OAuth, docs/PUBLICAR.md §7b). Te guía consola por consola, te dice qué pegar en cada campo y guarda
# las claves directamente en el proyecto «geeper» de Vercel: no quedan en el disco, en el repo ni en pantalla.
#
#   bash scripts/redes/preparar-apps-dimerso.sh              todo, en orden (puedes saltar lo que ya hiciste)
#   bash scripts/redes/preparar-apps-dimerso.sh youtube      sólo una red (youtube | tiktok | meta | secreto)
#   bash scripts/redes/preparar-apps-dimerso.sh --verificar  sólo comprobar lo que ya está publicado
set -euo pipefail
cd "$(dirname "$0")/../.."

PUENTE="https://geeper.vercel.app"
VC=(pnpm dlx vercel@latest)
B=$'\e[1m'; V=$'\e[32m'; A=$'\e[33m'; R=$'\e[31m'; N=$'\e[0m'

titulo() { printf '\n%s━━ %s ━━%s\n' "$B" "$1" "$N"; }
paso() { printf '\n%s%s.%s %s\n' "$B" "$1" "$N" "$2"; }
pega() { printf '     %s%-34s%s %s\n' "$A" "$1" "$N" "$2"; }
abrir() {
  printf '     Abriendo: %s\n' "$1"
  if command -v wslview >/dev/null; then wslview "$1" >/dev/null 2>&1 || true
  elif command -v cmd.exe >/dev/null; then cmd.exe /c start "" "$1" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null; then xdg-open "$1" >/dev/null 2>&1 || true
  elif command -v open >/dev/null; then open "$1" >/dev/null 2>&1 || true; fi
}
listo() { read -rp "     ${B}Enter${N} cuando esté hecho… " _; }
si() { local r; read -rp "$1 [s/N] " r; [[ "$r" =~ ^[sSyY]$ ]]; }

# Guarda una variable en Vercel (producción). El valor va por la entrada estándar: nunca en la línea de comandos.
guardar() {
  local nombre="$1" valor="$2"
  printf '%s' "$valor" | "${VC[@]}" env rm "$nombre" production -y >/dev/null 2>&1 || true
  if printf '%s' "$valor" | "${VC[@]}" env add "$nombre" production >/dev/null 2>&1; then
    printf '     %s✓%s %s guardada en Vercel\n' "$V" "$N" "$nombre"
  else
    printf '     %s✗ No se pudo guardar %s.%s Prueba a mano: %s env add %s production\n' "$R" "$nombre" "$N" "${VC[*]}" "$nombre"
    return 1
  fi
}
pedir_id() { local v; while :; do read -rp "     Pega el $2: " v; v="${v//[[:space:]]/}"; [[ -n "$v" ]] && break; done; ULTIMO_ID="$v"; guardar "$1" "$v"; }
pedir_secreto() { local v; while :; do read -rsp "     Pega el $2 (no se verá): " v; echo; v="${v//[[:space:]]/}"; [[ -n "$v" ]] && break; done; guardar "$1" "$v"; }

preparar_vercel() {
  titulo "Vercel (una vez)"
  if ! "${VC[@]}" whoami >/dev/null 2>&1; then
    echo "     Entra con la cuenta de Vercel que tiene el proyecto «geeper»."
    "${VC[@]}" login
  fi
  if [[ ! -f .vercel/project.json ]]; then
    echo "     Conecta esta carpeta con el proyecto «geeper» (elige ese proyecto si te pregunta)."
    "${VC[@]}" link --project geeper
  fi
  printf '     %s✓%s Vercel listo\n' "$V" "$N"
}

secreto() {
  titulo "Secreto del puente"
  echo "     Una clave al azar que sólo conoce el puente (sella los permisos mientras viajan)."
  guardar PUENTE_SECRETO "$(openssl rand -base64 48 | tr -d '\n/+=' | head -c 48)"
  guardar PUENTE_URL "$PUENTE"
}

comunes() {
  pega "Nombre de la app:" "Geeper"
  pega "Página de inicio / sitio web:" "$PUENTE"
  pega "Política de privacidad:" "$PUENTE/privacidad"
  pega "Términos del servicio:" "$PUENTE/terminos"
  pega "Correo de contacto:" "privacidad@dimerso.com"
  pega "Logo (1024×1024):" "escritorio/recursos-build/icon.png (en esta carpeta)"
}

youtube() {
  titulo "YouTube (Google Cloud) · ~15 min"
  echo "     Entra con la cuenta de Google de Dimerso que va a ser dueña de la app (no la personal)."
  paso 1 "Crea el proyecto."
  abrir "https://console.cloud.google.com/projectcreate"
  pega "Nombre del proyecto:" "Geeper Dimerso"
  listo
  paso 2 "Activa la API de YouTube: pulsa «Habilitar» (Enable)."
  abrir "https://console.cloud.google.com/apis/library/youtube.googleapis.com"
  listo
  paso 3 "Pantalla de consentimiento: «Google Auth Platform» → «Comenzar» (Get started) y después «Branding»."
  abrir "https://console.cloud.google.com/auth/branding"
  comunes
  pega "Público (Audience):" "Externo (External)"
  pega "Dominio autorizado:" "geeper.vercel.app"
  listo
  paso 4 "«Acceso a los datos» (Data access) → «Agregar o quitar permisos» → pega estos dos y «Actualizar»."
  abrir "https://console.cloud.google.com/auth/scopes"
  pega "Permiso 1:" "https://www.googleapis.com/auth/youtube.upload"
  pega "Permiso 2:" "https://www.googleapis.com/auth/youtube.readonly"
  listo
  paso 5 "«Público» (Audience) → «Usuarios de prueba» → agrega el correo de Google de CADA canal de cada negocio."
  abrir "https://console.cloud.google.com/auth/audience"
  echo "     (Mientras la app no esté verificada, sólo entran esos correos; hasta 100.)"
  listo
  paso 6 "«Clientes» (Clients) → «Crear cliente»."
  abrir "https://console.cloud.google.com/auth/clients/create"
  pega "Tipo de aplicación:" "Aplicación web (Web application)"
  pega "Nombre:" "Geeper puente"
  pega "URI de redireccionamiento autorizado:" "$PUENTE/api/oauth/vuelta/youtube"
  echo "     Pulsa «Crear». Se abre una ventana con el ID y el secreto: cópialos de ahí."
  pedir_id GEEPER_YOUTUBE_ID "ID de cliente (termina en .apps.googleusercontent.com)"
  pedir_secreto GEEPER_YOUTUBE_SECRETO "Secreto del cliente (empieza con GOCSPX-)"
  paso 7 "Confirma que la API quedó prendida en ESTE proyecto (si dice «Habilitar», púlsalo)."
  abrir "https://console.cloud.google.com/apis/library/youtube.googleapis.com?project=${ULTIMO_ID%%-*}"
  listo
}

tiktok() {
  titulo "TikTok (TikTok for Developers) · ~20 min"
  echo "     Entra con la cuenta de desarrollador de Dimerso (si no tienes, «Sign up» con el correo de Dimerso)."
  paso 1 "«Manage apps» → «Connect an app» (o «Create app»), tipo Individual u Organization (Dimerso)."
  abrir "https://developers.tiktok.com/apps/"
  listo
  paso 2 "En «App details» llena:"
  pega "App name:" "Geeper"
  pega "Category:" "Video"
  pega "Description:" "Geeper publica los videos que cada negocio produce en sus propias cuentas de TikTok."
  pega "Terms of Service URL:" "$PUENTE/terminos"
  pega "Privacy Policy URL:" "$PUENTE/privacidad"
  pega "Platforms:" "Web  →  Website URL: $PUENTE"
  pega "App icon:" "escritorio/recursos-build/icon.png"
  listo
  paso 3 "«Add products»: agrega «Login Kit» y «Content Posting API»."
  pega "Login Kit → Web → Redirect URI:" "$PUENTE/api/oauth/vuelta/tiktok"
  pega "Content Posting API:" "activa «Direct Post»"
  listo
  paso 4 "«Scopes»: deja marcados estos cuatro."
  pega "Scopes:" "user.info.basic, video.upload, video.publish, video.list"
  listo
  paso 5 "«Sandbox» → «Target users»: agrega la cuenta de TikTok de CADA negocio (hasta 10)."
  echo "     (Así funciona ya, en privado, antes de que TikTok apruebe la app.)"
  listo
  paso 6 "Arriba, en la app (Sandbox o Production), copia «Client key» y «Client secret»."
  pedir_id GEEPER_TIKTOK_ID "Client key"
  pedir_secreto GEEPER_TIKTOK_SECRETO "Client secret"
  if si "     ¿TikTok YA aprobó la auditoría de Content Posting (publica en público)?"; then guardar GEEPER_TIKTOK_DIRECTA 1; fi
}

meta() {
  titulo "Instagram y Facebook (Meta for Developers) · ~25 min"
  echo "     Entra con el Facebook que administra las páginas y el portafolio comercial de Dimerso."
  paso 1 "«Crear app». Casos de uso: marca «Administrar todo en tu página» y «Administrar mensajes y contenido en Instagram»."
  abrir "https://developers.facebook.com/apps/creation/"
  pega "Nombre de la app:" "Geeper"
  pega "Correo:" "privacidad@dimerso.com"
  pega "Portafolio comercial:" "el de Dimerso"
  listo
  paso 2 "«Configuración de la app» → «Básica»: llena y «Guardar cambios»."
  echo "     (Arriba en esa página están el «Identificador de la app» y la «Clave secreta»: son los de Facebook.)"
  pega "Dominios de la app:" "geeper.vercel.app"
  pega "URL de la política de privacidad:" "$PUENTE/privacidad"
  pega "URL de las condiciones del servicio:" "$PUENTE/terminos"
  pega "Instrucciones para eliminar datos:" "$PUENTE/borrar-datos"
  pega "Ícono (1024×1024):" "escritorio/recursos-build/icon.png"
  pega "Categoría:" "Negocios y páginas (Business and pages)"
  pedir_id GEEPER_FACEBOOK_ID "Identificador de la app (App ID)"
  pedir_secreto GEEPER_FACEBOOK_SECRETO "Clave secreta de la app (App secret)"
  paso 3 "Caso de uso de la página → «Personalizar»: agrega estos permisos. Después «Inicio de sesión con Facebook» → «Configuración»."
  pega "Permisos:" "pages_show_list, pages_manage_posts, pages_read_engagement, read_insights"
  pega "URI de redireccionamiento válidos:" "$PUENTE/api/oauth/vuelta/facebook"
  listo
  paso 4 "Instagram: las apps nuevas de Meta sólo tienen el «inicio de sesión unificado» (usa la app de Facebook)."
  echo "     Casos de uso → «Administrar mensajes y contenido en Instagram» → «Personalizar» → «API setup with Unified login»."
  pega "Registra la URL de redireccionamiento:" "$PUENTE/api/oauth/vuelta/instagram"
  echo "     Después: «Inicio de sesión con Facebook para empresas» → «Configuraciones» → «Crear configuración»"
  echo "     (no uses la plantilla de Instagram: trae token de sistema, anuncios y mensajes, y no trae páginas)."
  pega "Nombre:" "Geeper"
  pega "Variación:" "General"
  pega "Token de acceso:" "Token de acceso de usuario"
  pega "Activos:" "Páginas y Cuentas de Instagram"
  pega "Permisos:" "pages_show_list, pages_read_engagement, pages_manage_posts, read_insights, business_management, instagram_basic, instagram_content_publish, instagram_manage_insights"
  pedir_id GEEPER_META_CONFIG "Identificador de configuración"
  echo "     (Con la configuración, Instagram entra con la app de Facebook: no hace falta GEEPER_INSTAGRAM_ID.)"
  paso 5 "«Roles de la app» → «Roles»: agrega como evaluador el Facebook o el Instagram de CADA negocio que no seas tú."
  abrir "https://developers.facebook.com/apps/"
  echo "     Cada persona acepta la invitación (Instagram: Configuración → Apps y sitios web → Invitaciones de evaluador)."
  echo "     Las cuentas de Instagram tienen que ser profesionales (empresa o creador)."
  listo
}

verificar() {
  titulo "Comprobación"
  local ok=1
  for p in privacidad terminos borrar-datos; do
    if curl -fs -o /dev/null -m 15 "$PUENTE/$p"; then printf '     %s✓%s %s/%s\n' "$V" "$N" "$PUENTE" "$p"
    else printf '     %s✗%s %s/%s todavía no abre (falta publicar la versión)\n' "$R" "$N" "$PUENTE" "$p"; ok=0; fi
  done
  local apps
  if apps=$(curl -fs -m 15 "$PUENTE/api/oauth/apps" 2>/dev/null); then
    for r in youtube tiktok instagram facebook; do
      # Sólo el objeto «apps» (la lista «vuelta» siempre trae las cuatro redes).
      if node -e 'const a=JSON.parse(process.argv[1]).apps||{};process.exit(typeof a[process.argv[2]]==="string"&&a[process.argv[2]]?0:1)' "$apps" "$r" 2>/dev/null; then printf '     %s✓%s %s: el puente tiene la app\n' "$V" "$N" "$r"
      else printf '     %s✗%s %s: el puente todavía no tiene la app\n' "$R" "$N" "$r"; ok=0; fi
    done
  else
    printf '     %s✗%s El puente todavía no responde (falta publicar la versión o volver a publicarla tras guardar las claves)\n' "$R" "$N"; ok=0
  fi
  if ((ok)); then printf '\n%s¡Listo!%s En Geeper: Cuentas → elige el negocio → «Conectar».\n' "$V$B" "$N"; else return 1; fi
}

case "${1:-todo}" in
  --verificar) verificar ;;
  secreto) preparar_vercel; secreto ;;
  youtube) preparar_vercel; youtube ;;
  tiktok) preparar_vercel; tiktok ;;
  meta|instagram|facebook) preparar_vercel; meta ;;
  meta-config) preparar_vercel; titulo "Configuración del inicio de sesión de Meta"; pedir_id GEEPER_META_CONFIG "Identificador de configuración" ;;
  todo)
    preparar_vercel
    secreto
    if si $'\n¿Preparo YouTube ahora?'; then youtube; fi
    if si $'\n¿Preparo TikTok ahora?'; then tiktok; fi
    if si $'\n¿Preparo Instagram y Facebook ahora?'; then meta; fi
    titulo "Último paso"
    echo "     Las claves ya están en Vercel. Para que el puente las use hay que publicar (o volver a publicar) Geeper."
    echo "     Dile a Claude: «publica la versión del puente de redes». Después corre:"
    echo "       bash scripts/redes/preparar-apps-dimerso.sh --verificar"
    ;;
  *) echo "Uso: $0 [todo|secreto|youtube|tiktok|meta|meta-config|--verificar]"; exit 2 ;;
esac
