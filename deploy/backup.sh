#!/usr/bin/env bash
# Saves the database to deploy/backups. Keeps the newest 14 daily and 14 before-deploy files.
# Usage: ./backup.sh [label]
set -euo pipefail
cd "$(dirname "$0")"
umask 077

label="${1:-daily}"
mkdir -p backups
file="backups/$label-$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "$file.partial"' EXIT

docker compose exec -T postgres pg_dump -U infinity -Fc infinity > "$file.partial"
mv "$file.partial" "$file"
echo "Saved deploy/$file"

case "$label" in
  daily | before-deploy) ls -1t "backups/$label-"*.dump | tail -n +15 | xargs -r rm -- ;;
esac
