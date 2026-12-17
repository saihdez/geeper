#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
for programa in pnpm node gh git codex flock; do command -v "$programa" >/dev/null; done
codex login status
test -x "${GEEPER_LLAMA:-$HOME/dev/video-tools/src/llama.cpp/build/bin/llama-completion}"
test -r "${GEEPER_MODELO_PLAN:-$HOME/dev/video-tools/modelos/gguf/Qwen3.8-27B-UD-IQ3_S.gguf}"
mkdir -p "$HOME/.config/systemd/user/geeper-opiniones.service.d"
modo=0
if [[ "${1:-}" == --publico ]]; then modo=1; fi
printf '[Service]\nEnvironment=GEEPER_PLAN_PUBLICO=%s\n' "$modo" > "$HOME/.config/systemd/user/geeper-opiniones.service.d/plan.conf"
install -m 644 scripts/opiniones/systemd/geeper-opiniones.{service,timer} "$HOME/.config/systemd/user/"
if ! systemctl --user show-environment >/dev/null 2>&1; then
  systemctl is-active --quiet cron || { echo 'Sin systemd de usuario ni cron activo.'; exit 1; }
  tabla=$(mktemp)
  trap 'rm -f "$tabla" "$tabla.err"' EXIT
  if ! LC_ALL=C crontab -l >"$tabla" 2>"$tabla.err"; then
    grep -q '^no crontab for ' "$tabla.err" || { cat "$tabla.err"; exit 1; }
  fi
  sed -i '/ # geeper-opiniones$/d' "$tabla"
  mkdir -p "$HOME/.local/share/geeper/opiniones"
  cat >>"$tabla" <<'CRON'
*/15 * * * * /bin/bash -lc 'export XDG_RUNTIME_DIR=/run/user/$(id -u); systemctl --user is-active --quiet geeper-opiniones.timer 2>/dev/null && exit 0; source "$HOME/.nvm/nvm.sh"; nvm use 24 >/dev/null; cd "$HOME/dev/dimerso/products/geeper" || exit 1; export GEEPER_PLAN_PUBLICO=$(sed -n "s/^Environment=GEEPER_PLAN_PUBLICO=//p" "$HOME/.config/systemd/user/geeper-opiniones.service.d/plan.conf"); umask 077; exec bash scripts/opiniones/vuelta.sh >"$HOME/.local/share/geeper/opiniones/ultimo-cron.log" 2>&1' # geeper-opiniones
CRON
  crontab "$tabla"
  echo 'Cron activo cada 15 minutos mientras WSL esté encendido. Cede el turno si se activa el temporizador de systemd.'
  exit 0
fi
systemctl --user daemon-reload
systemctl --user enable --now geeper-opiniones.timer
systemctl --user restart geeper-opiniones.timer
systemctl --user start --no-block geeper-opiniones.service
systemctl --user list-timers geeper-opiniones.timer
