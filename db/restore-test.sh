#!/usr/bin/env bash
# Restore check (part 1, step 11): decrypt a dump into a throwaway container and compare
# row counts of every public table with the live database.
#   db/restore-test.sh <dump.age> <age identity file> [database]    (database: aistudio, the default, or n8n)
set -euo pipefail
dump=${1:?dump file}; identity=${2:?age identity file}; db=${3:-aistudio}
cd "$(dirname "$0")/.."

counts() { # table, row count; $@ = command that runs psql
  "$@" -Atc "select table_name || ' ' || (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.' || quote_ident(table_name), false, true, '')))[1]::text
             from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1"
}

c=$(docker run -d --rm -e POSTGRES_PASSWORD=throwaway pgvector/pgvector:pg16)   # keep the tag in step with docker-compose.yml
trap 'docker stop "$c" >/dev/null' EXIT
until docker exec "$c" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 2   # the entrypoint restarts the server once after init
docker exec "$c" psql -U postgres -qc 'create extension if not exists vector' -c 'create role aistudio superuser login' -c 'create role aistudio_app login' -c 'create role aistudio_worker login' -c 'create role n8n login'  # roles are not in a dump

age -d -i "$identity" "$dump" | docker exec -i "$c" pg_restore -U postgres -d postgres --no-owner --role=aistudio --exit-on-error

diff <(counts docker compose exec -T db psql -U aistudio -d "$db") \
     <(counts docker exec "$c" psql -U postgres -d postgres) && echo "restore ok ($db): row counts match for every table"
