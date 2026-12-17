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
systemctl --user daemon-reload
systemctl --user enable --now geeper-opiniones.timer
systemctl --user restart geeper-opiniones.timer
systemctl --user start --no-block geeper-opiniones.service
systemctl --user list-timers geeper-opiniones.timer
