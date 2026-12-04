#!/usr/bin/env bash
# Runner locale pronto per futuro Mac Mini attivo 24/7 (via launchd o cron).
# Uso: ./scripts/macmini_runner.sh daily|weekly

set -euo pipefail

MODE="${1:-daily}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

if [[ -f ".venv/bin/activate" ]]; then
  # shellcheck disable=SC1091
  source ".venv/bin/activate"
fi

if [[ -f ".env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

python3 -m scripts.generate_briefing --mode "$MODE"

if [[ -n "$(git status --porcelain docs/data)" ]]; then
  git add docs/data
  git commit -m "chore(${MODE}): rassegna $(TZ=Europe/Rome date +%Y-%m-%d)"
  git push
fi
