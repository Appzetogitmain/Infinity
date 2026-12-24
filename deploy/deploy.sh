#!/usr/bin/env bash
# Updates the server to the latest code of the current branch.
# Usage: ./deploy.sh [--no-pull]
set -euo pipefail
cd "$(dirname "$0")"

# In a function, so that git pull can safely replace this file while it runs.
main() {
  [ -f .env ] || { echo "Missing deploy/.env. Copy .env.example and fill it in." >&2; exit 1; }
  [ "${1:-}" = "--no-pull" ] || git pull --ff-only

  docker compose --profile tools build
  local db=postgres services
  services="$(docker compose config --services)"
  grep -qx postgres <<< "$services" || db=postgres-dev # docker-compose.one-db.yml is on
  docker compose up -d --wait "$db" redis

  ./backup.sh before-deploy
  docker compose run --rm migrate

  docker compose up -d --remove-orphans --wait --wait-timeout 180
  docker image prune -f >/dev/null
  docker compose ps
  echo "Deployed $(git rev-parse --short HEAD)"
  exit
}
main "$@"
