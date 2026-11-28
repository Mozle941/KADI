#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.." && pwd)"
COMPOSE_FILE="${E2E_COMPOSE_FILE:-$ROOT/compose.e2e.yml}"
cd "$ROOT"

compose() { docker compose -f "$COMPOSE_FILE" "$@"; }
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  compose down --remove-orphans || status=1
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose up --build --wait
./node_modules/.bin/tsx tests/e2e/docker/runner.ts
