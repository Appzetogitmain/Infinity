#!/usr/bin/env bash
# Saves the database and the uploaded files to deploy/backups. Keeps the newest 14 daily and 14 before-deploy copies.
# Usage: ./backup.sh [label]
set -euo pipefail
cd "$(dirname "$0")"
umask 077

label="${1:-daily}"
mkdir -p backups
file="backups/$label-$(date -u +%Y%m%dT%H%M%SZ).dump"
uploads="${file%.dump}.files.tar"
trap 'rm -f "$file.partial" "$uploads.partial"' EXIT

# The live database, or the shared one when docker-compose.one-db.yml is turned on.
db=postgres name=infinity
services="$(docker compose config --services)"
grep -qx postgres <<< "$services" || { db=postgres-dev name=infinity_dev; }
docker compose exec -T "$db" pg_dump -U "$name" -Fc "$name" > "$file.partial"
mv "$file.partial" "$file"
echo "Saved deploy/$file"

# Uploaded photos and documents. On a new server the API does not run yet, so there are none.
if [ -n "$(docker compose ps -q --status running api)" ]; then
  docker compose exec -T api tar -C /storage -cf - . > "$uploads.partial"
  mv "$uploads.partial" "$uploads"
  echo "Saved deploy/$uploads"
fi

case "$label" in
  daily | before-deploy)
    ls -1t "backups/$label-"*.dump | tail -n +15 | xargs -r rm --
    { ls -1t "backups/$label-"*.files.tar 2>/dev/null || true; } | tail -n +15 | xargs -r rm --
    ;;
esac
