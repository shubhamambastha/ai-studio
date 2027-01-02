#!/usr/bin/env bash
# Deletes saved YouTube answers that were last refreshed more than N days ago. Nothing else deletes them.
# YouTube's terms allow 30 days at most without a refresh. Channels, liked videos, notes and runs are never touched.
#   db/delete-old-youtube.sh [days, default 30]
set -euo pipefail
days=${1:-30}
[[ $days =~ ^[0-9]{1,4}$ ]] || { echo "Give a whole number of days, for example: db/delete-old-youtube.sh 30" >&2; exit 1; }
cd "$(dirname "$0")/.."
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U aistudio -d aistudio -qAtc "$1" </dev/null; }
old="fetched_at < now() - interval '$days days'"

n=$(sql "select count(*) from youtube_answers where $old")
if [[ $n == 0 ]]; then echo "Nothing is older than $days days."; exit; fi
read -rp "Delete $n saved YouTube answers older than $days days? This can't be undone. [y/N] " yes
[[ $yes == [yY]* ]] || { echo "Nothing was deleted."; exit; }
echo "Deleted $(sql "with gone as (delete from youtube_answers where $old returning 1) select count(*) from gone")."
