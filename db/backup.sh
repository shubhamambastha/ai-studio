#!/usr/bin/env bash
# Nightly backup (part 1, step 11): pg_dump -Fc, encrypted with age, 14 kept.
# Needs: BACKUP_DIR (the NAS backups folder), AGE_RECIPIENT (public key). Run from cron at 03:00.
# n8n runs on your own server and is backed up there. Its workflows are in n8n/workflows/ (part 6).
set -euo pipefail
: "${BACKUP_DIR:?set BACKUP_DIR}" "${AGE_RECIPIENT:?set AGE_RECIPIENT}"
cd "$(dirname "$0")/.."

out="$BACKUP_DIR/aistudio-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
# Saved YouTube answers are left out, so a backup doesn't keep what db/delete-old-youtube.sh deletes. The API reads them again.
# pipefail: a failed pg_dump or age fails the script, and the .tmp file is never promoted.
docker compose exec -T db pg_dump -U aistudio -d aistudio -Fc --exclude-table-data=youtube_answers | age -r "$AGE_RECIPIENT" > "$out.tmp"
mv "$out.tmp" "$out"
echo "wrote $out ($(wc -c < "$out") bytes)"

# Keep the newest 14.
ls -1t "$BACKUP_DIR"/aistudio-*.dump.age | tail -n +15 | while read -r old; do rm -- "$old"; done
