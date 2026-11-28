# Part 1: PostgreSQL and Redis

**Status:** all 12 steps pass on real PostgreSQL 16 (pgvector 0.8.7) and Redis 7.4 in Docker, run on the build machine on 2026-11-29. Still to do: the same run on the VM, and a scheduled backup there.
**Services:** `db` (pgvector/pgvector:pg16), `migrate` (one-off job), `redis` (Redis 7.4)
**Features:** foundation for all; AP-04 and PL-05 (audit); NF-03 (spend limits); NF-05 (backups); OB-01 to OB-05 (observability); ME-06 (retrieval)

![PostgreSQL setup](../images/postgres-setup.png)

## Purpose

Hold all product data reliably, apply schema changes in a controlled way, and run the queue and cache infrastructure.

## Scope

**In:** database service, extensions, migrations, grants and roles, the migration job, backups, Redis service.
**Out:** data access code (part 2). LangGraph checkpoint tables (created in part 4 in the `langgraph` schema).

## Depends on

- Docker Compose on the Ubuntu VM, reachable over Tailscale.
- `.env` with the passwords listed below.

## Interfaces

- Database host `db`, port 5432, on the internal Docker network only.
- Redis host `redis`, port 6379, internal only, with a password.
- Schemas: `public` for product data, `langgraph` for checkpoints. The `n8n` database for n8n is created in part 6.

## Configuration

| Variable | Purpose |
|---|---|
| `POSTGRES_PASSWORD` | Owner role `aistudio`. Used only by the migration job and for maintenance |
| `DB_APP_PASSWORD` | Role `aistudio_app`, used by the API |
| `DB_WORKER_PASSWORD` | Role `aistudio_worker`, used by the worker |
| `REDIS_PASSWORD` | Redis password |
| `N8N_DB_PASSWORD` | Role used by n8n (part 6) |

Use letters and digits only in `POSTGRES_PASSWORD`, so the connection string stays valid.

## Files

| Path | Purpose |
|---|---|
| `db/init/000-extensions.sql` | Creates the `vector` extension. Runs once, on an empty volume |
| `db/migrations/001_initial.sql` to `007_embeddings.sql` | Schema, applied in order |
| `db/grants.sql` | Roles and privileges. Runs after every migration run. Idempotent |
| `db/migrate.mjs` | Runner: creates the app roles, applies unapplied migrations, then runs `grants.sql` |
| `db/verify.sql` | Checks for steps 3 and 5 to 10. Runs as the owner, rolls back, prints `part 1 checks passed` |
| `db/backup.sh` | Nightly dump, encrypted with `age`, 14 kept (step 11) |
| `db/restore-test.sh` | Restores a dump into a throwaway container and compares row counts (step 11) |
| `db/package.json`, `db/package-lock.json` | The runner's only dependency, `pg` |

## Migration plan

| Migration | Adds | Step |
|---|---|---|
| `001_initial` | Core tables: workspaces, agents, pipelines, runs, steps, approvals, artifacts, memories, integrations, audit events | 4 |
| `002_usage_budget` | Token and cost columns on `steps`; budget, spend, and cancel columns on `runs` | 5 |
| `003_assets` | `assets` table | 6 |
| `004_agent_config` | Temperature, output limits, output schema, provider options, and execution permissions on `agents` | 7 |
| `005_observability` | Provider, model, and error on `steps`; `model_calls` and `tool_calls` tables | 8 |
| `006_external_actions` | `external_actions` (idempotency and approval tracking) and `approval_policies` with seeded defaults | 9 |
| `007_embeddings` | `vector(1536)` columns on `memories`; `artifact_chunks` table; HNSW indexes | 10 |

After all migrations, the database has 16 product tables, plus `schema_migrations` (17 in `public`).

## Build steps

### Step 1: Start the database on an empty volume

Run `docker compose up -d db`, then `docker compose logs db`.

**Done when:** the logs show `000-extensions.sql` ran with no errors, and `docker compose exec db psql -U aistudio -d aistudio -c '\dx'` lists `vector`.

### Step 2: Add a health check

`db` has a `pg_isready` health check. The `migrate` job waits for it.

**Done when:** `docker compose ps` shows `db` as healthy.

### Step 3: Roles and privileges

The owner role `aistudio` owns every object. It runs migrations, and no application uses it.

- `aistudio_app` (API): can select, insert, update, and delete in `public`. Cannot run DDL.
- `aistudio_worker` (worker): owns the `langgraph` schema. Has no access to `public`. It writes product records through the API.
- `audit_events`, `model_calls`, and `tool_calls` are append-only for `aistudio_app`. It can read and insert them, and it cannot update or delete them.

`db/grants.sql` sets these, and the runner applies it after every run.

Run `docker compose exec -T db psql -U aistudio -d aistudio -v ON_ERROR_STOP=1 -f - < db/verify.sql` to check this step and steps 5 to 10 in one go.

**Done when:** connecting as `aistudio_app` and running `DROP TABLE runs` fails. Running `UPDATE audit_events` and `DELETE FROM model_calls` also fails. Connecting as `aistudio_worker` can't read `public.runs`.

### Step 4: Migration runner

`db/migrate.mjs` does the following, in one run:
1. Takes a Postgres advisory lock, so two runs can't overlap.
2. Creates or updates the `aistudio_app` and `aistudio_worker` roles from their passwords.
3. Applies each unapplied file in `db/migrations`, in name order. Each file runs in its own transaction and is recorded in `schema_migrations`.
4. Runs `db/grants.sql`.

Run it with the `migrate` job:

```bash
docker compose --profile tools run --rm migrate
```

**Done when:** the first run applies `001` through `007`. A second run applies nothing and still succeeds. Stopping a run partway through leaves the last migration unapplied, and the next run applies it.

### Step 5: Usage and budget columns (`002`)

- `steps`: `input_tokens`, `output_tokens`, `cost_usd`.
- `runs`: `budget_usd`, `spent_usd`, `cancel_requested`. Part 2, step 10 uses the cancel flag.

These support NF-03.

**Done when:** a test row stores usage values, and `cancel_requested` defaults to false.

### Step 6: Assets (`003`)

`assets` records where footage and renders live: storage URI, MIME type, size, SHA-256, source (`drive`, `nas`, or `render`), rights note, and retention state. Binary media stays out of Postgres.

**Done when:** an insert with a checksum reads back correctly.

### Step 7: Agent configuration (`004`)

`agents` gets `temperature` (0 to 1), `max_output_tokens`, `output_schema`, `provider_options`, and `execution_permissions`. The `provider` column is restricted to `anthropic`, `openai`, `gemini`, and `openai_compatible`.

**Done when:** an existing agent row reads back with the defaults, and an unknown provider or a temperature of 1.5 is rejected.

### Step 8: Observability tables (`005`)

- `steps`: `provider`, `model`, `error`.
- `model_calls`: one row per model attempt, with tokens, cost, latency, status, error class, attempt number, and a prompt hash and size. Prompts are not stored.
- `tool_calls`: one row per tool call, with redacted input, an output summary, status, error, and duration.

**Done when:** a test row can be inserted into each table, and the indexes on `run_id` and `step_id` exist.

### Step 9: External actions and approval policies (`006`)

- `external_actions`: idempotency key (unique), status, approval link, external ID, attempts, and last error. Part 6 uses it.
- `approval_policies`: for each workspace or for all workspaces, whether an action type needs approval. The seeded defaults require approval for `clickup.create_tasks`, `drive.upload`, `footage.delete`, and `publish.social`. They don't require it for `notify`.

**Done when:** the seeded policies read back, and inserting a second default policy for the same action type is refused.

### Step 10: Embeddings (`007`)

- `memories.embedding` and `artifact_chunks.embedding` are `vector(1536)`, for OpenAI `text-embedding-3-small`.
- HNSW indexes use cosine distance.
- Only chunks of approved artifacts are written to `artifact_chunks`.

Changing the embedding model means changing the dimension, and then re-indexing every row.

**Done when:** the column dimension is 1536, and a test vector can be stored and found by nearest-neighbour search.

### Step 11: Backups

- Nightly `pg_dump -Fc` for the `aistudio` database. Add the `n8n` database when part 6 creates it.
- Write the dumps to the NAS `backups/` folder (see [07-nas-media-storage.md](07-nas-media-storage.md)).
- Encrypt each dump with `age` or GPG before it leaves the VM.
- Keep 14 daily dumps.

Run `db/backup.sh` from cron at 03:00, with `BACKUP_DIR` and `AGE_RECIPIENT` set. Keep the `age` identity (private key) in the password manager, not on the NAS. Test a restore with `db/restore-test.sh <dump> <identity>`. Roles live outside a dump, so a restore into a fresh cluster needs the migrate job (or the script's `create role` lines) first.

**Done when:** a dump file appears on the NAS. Restoring it into a throwaway container gives matching row counts for every table.

### Step 12: Redis

Redis 7.4 runs with a password, no published ports, and append-only persistence.

**Done when:** a throwaway container on the internal network runs `redis-cli -a "$REDIS_PASSWORD" ping` and gets `PONG`.

## Verification

- Run the migration job twice. The second run must apply nothing.
- Role checks from steps 3 and 9.
- Row checks after steps 5 to 10.
- Backup restore test after step 11: `db/restore-test.sh`.
- Before production: run the migrations on a copy of real data, then run the workflow regression tests from parts 4 and 5.

## Test record (2026-11-29, Docker on the build machine)

- `docker compose up -d db redis`: `db` healthy, `000-extensions.sql` ran, `\dx` lists `vector` 0.8.7.
- Migrate job: first run applied `001` to `007`. The second run applied nothing and succeeded. 16 product tables plus `schema_migrations`.
- `db/verify.sql` passed: role refusals (step 3), defaults, constraints, seeded policies, 1536-dimension vectors and nearest-neighbour search (steps 5 to 10).
- Backup: `db/backup.sh` wrote an encrypted dump, and kept 14 when 15 existed. `db/restore-test.sh` restored it into a throwaway container with matching row counts, including a row with an embedding.
- Redis: `PONG` with the password from a throwaway container on the internal network, `NOAUTH` without it, `appendonly yes`, no published ports.
- Not covered: the VM, a cron schedule, writing to the NAS, and a restore of real data.

## Test record (2026-11-28)

- All seven migrations applied in order on an embedded PostgreSQL with pgvector, and the 16 expected tables were created.
- The seeded approval policies and the agent column defaults read back correctly.
- The provider check and the temperature check rejected invalid values.
- `grants.sql` applied, and the `aistudio_app` privileges match step 3.

That run used an embedded engine, which isn't a real PostgreSQL 16 server. The 2026-11-29 run above replaces it.

## Risks and open questions

- Restores are the real test of a backup. Schedule the restore check, not just the dump.
- Migrations `004` and `005` change the shape of agents and steps. Run them on a copy of real data first.
- Keep every password out of git. `.env` is gitignored.

## Done when

- Steps 1 to 12 pass on the VM.
- The API and worker can each connect with their own role.
- A backup has been restored successfully.
