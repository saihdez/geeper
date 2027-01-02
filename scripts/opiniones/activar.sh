#!/usr/bin/env bash
# Completa la instalación del proyecto que ya tiene BUZON_REPO y BUZON_SECRETO.
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")/../.."
v() { npx --yes vercel@69.2.0 "$@"; }
case "${1:-}" in
  --publico) echo "Los planes filtrados serán públicos antes de la aprobación." ;;
  "") echo "Los planes se publicarán después de tu aprobación." ;;
  *) echo "Uso: bash scripts/opiniones/activar.sh [--publico]"; exit 1 ;;
esac
pnpm exec tsc -p buzon/tsconfig.json --noEmit
test "$(gh api user --jq .id)" = 106780190
test "$(gh api repos/saihdez/geeper-buzon --jq .private)" = true
v project inspect geeper-buzon --scope saihdezs-projects >/dev/null
echo 'Pega el token de GitHub con clic derecho y pulsa Enter. No verás los caracteres.'
while true; do
  if ! IFS= read -rsp 'Token para geeper-buzon: ' token </dev/tty; then
    echo 'No se pudo leer la entrada. Abre una terminal interactiva de WSL.'
    exit 1
  fi
  echo
  token="${token//$'\r'/}"
  token="${token#"${token%%[![:space:]]*}"}"
  token="${token%"${token##*[![:space:]]}"}"
  if [[ ! "$token" =~ ^github_pat_[a-zA-Z0-9_]+$ ]]; then
    echo 'Se esperaba un token fine-grained que comience por github_pat_. Vuelve a pegarlo o pulsa Ctrl+C para salir.'
    continue
  fi
  if GH_TOKEN="$token" gh api "repos/saihdez/geeper-buzon/issues?per_page=1" --silent; then
    echo 'GitHub confirmó acceso de lectura. Guardando el permiso en Vercel…'
    break
  fi
  echo 'No se pudo consultar el buzón privado. Revisa la conexión, la vigencia y el acceso a Issues. Pulsa Ctrl+C para salir.'
done
if ! printf %s "$token" | v env add BUZON_GITHUB_TOKEN --scope saihdezs-projects -p geeper-buzon -e production --sensitive --force --yes; then
  echo 'No se pudo guardar BUZON_GITHUB_TOKEN en Vercel. Revisa el error de la CLI.'
  exit 1
fi
unset token
carpeta=$(mktemp -d)
trap 'rm -rf -- "$carpeta"' EXIT
git archive HEAD:buzon | tar -x -C "$carpeta"
v deploy "$carpeta" --scope saihdezs-projects --project geeper-buzon --prod --yes
node --input-type=module <<'JS'
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
const url = "https://geeper-buzon.vercel.app/api/";
const r = await fetch(url+"opinion", {method:"POST",headers:{"content-type":"application/json"},
  body: JSON.stringify({v:1,tipo:"gusto",texto:"",instalacion:randomUUID(),contexto:{version:"0.1.0",modo:"dev",plataforma:"linux",valoracion:"bien"}})});
if (r.status !== 201) throw Error("Envío fallido HTTP "+r.status+". Revisa Issues de lectura y escritura.");
const {id} = await r.json();
if (!/^[1-9]\d*\.[\w-]{43}$/.test(id)) throw Error("Respuesta sin firma");
const n = id.split(".")[0];
const [estado] = await (await fetch(url+"estado?ids="+encodeURIComponent(id))).json();
if (estado?.id !== id || estado.estado !== "recibida") throw Error("No se pudo verificar el estado");
execFileSync("gh", ["issue","close",n,"-R","saihdez/geeper-buzon"]);
console.log("Envío y consulta confirmados. Prueba privada cerrada #"+n);
JS
bash scripts/opiniones/instalar.sh "$@"
