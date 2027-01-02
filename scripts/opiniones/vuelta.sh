#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
dir="$HOME/.local/share/geeper/opiniones"
mkdir -p "$dir"
exec flock -n "$dir/vuelta.lock" node --import tsx scripts/opiniones/automatizar.ts
