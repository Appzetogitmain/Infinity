#!/usr/bin/env bash
# Replaces the database with a backup. Run ./deploy.sh once before this on a new server.
# Usage: ./restore.sh backups/daily-....dump
set -euo pipefail
[ -f "${1:-}" ] || { echo "Usage: ./restore.sh <backup file>" >&2; exit 1; }
file="$(realpath "$1")"
cd "$(dirname "$0")"
services="$(docker compose config --services)"
grep -qx postgres <<< "$services" || { echo "docker-compose.one-db.yml is on. This script only restores the old live database." >&2; exit 1; }

read -rp "This replaces ALL data in the live database. Type 'restore' to continue: " answer
[ "$answer" = "restore" ] || { echo "Cancelled."; exit 1; }

pg() { docker compose exec -T postgres "$@"; }

# Load into a separate database first. If the file is bad, live data is not touched.
pg dropdb -U infinity --if-exists --force infinity_restore
pg createdb -U infinity -T template0 infinity_restore
pg pg_restore -U infinity -d infinity_restore --no-owner --exit-on-error < "$file"

docker compose stop api worker
# Whatever happens next, start the app again.
trap 'docker compose up -d --wait' EXIT
./backup.sh before-restore
pg dropdb -U infinity --force infinity
pg psql -U infinity -d postgres -v ON_ERROR_STOP=1 -c 'ALTER DATABASE infinity_restore RENAME TO infinity'
docker compose run --rm migrate
echo "Restored $file"
