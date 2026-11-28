#!/usr/bin/env bash
# Nightly backup (part 1, step 11): pg_dump -Fc, encrypted with age, 14 kept of each database.
# Dumps the aistudio database and n8n's database (part 6, step 9).
# Needs: BACKUP_DIR (the NAS backups folder), AGE_RECIPIENT (public key). Run from cron at 03:00.
# The n8n encryption key is not in the database. Keep a copy of N8N_ENCRYPTION_KEY in the password manager.
set -euo pipefail
: "${BACKUP_DIR:?set BACKUP_DIR}" "${AGE_RECIPIENT:?set AGE_RECIPIENT}"
cd "$(dirname "$0")/.."

for db in aistudio n8n; do
  out="$BACKUP_DIR/$db-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
  # pipefail: a failed pg_dump or age fails the script, and the .tmp file is never promoted.
  docker compose exec -T db pg_dump -U aistudio -d "$db" -Fc | age -r "$AGE_RECIPIENT" > "$out.tmp"
  mv "$out.tmp" "$out"
  echo "wrote $out ($(wc -c < "$out") bytes)"

  # Keep the newest 14.
  ls -1t "$BACKUP_DIR/$db"-*.dump.age | tail -n +15 | while read -r old; do rm -- "$old"; done
done
