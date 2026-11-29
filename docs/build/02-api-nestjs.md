# Part 2: API (NestJS)

**Status:** in progress. Steps 1 to 12, 14 and 15 done (scaffold, health, database access, seed, owner login, validation and errors, workspaces, agents and pipelines, start a run, internal endpoints, approvals, cancel and retry, memories, audit trail, live event stream, execution history, artifacts read endpoints; migrations `008` to `010` add what the worker, decisions and memory edits store). Step 13 (HTTPS entry point) waits for the server and Tailscale. `npm run smoke` in `api/` is the curl-style check this part's Verification section asks for; extend it as each step lands. `POST /workspaces` is not built: the three workspaces are seeded and `kind` is limited to those three. Routes live under `/api/v1`, as in [api.md](../api.md).
**Service:** `api` (TypeScript, NestJS)
**Features:** PL-01, PL-02, PL-03, PL-05, RN-01 to RN-06, AP-01 to AP-04, AG-01 to AG-05, ME-03, ME-04, NF-01, NF-04

![API structure](../images/api-modules.png)

## Purpose

The one writer of product data. It authenticates the owner, serves the UI, receives calls from the workers, and queues jobs for the worker.

## Scope

**In:** auth, workspaces, agents, pipelines, runs, approvals, artifacts, memories, audit log, internal endpoints for workers, BullMQ job queues, health checks, HTTPS entry point.
**Out:** running agents (part 4), the UI (part 5), external integrations (parts 6 to 8).

## Depends on

Part 1: database, `aistudio_app` role, Redis.

## Interfaces

**Public (UI, session cookie)**

| Method and path | Purpose |
|---|---|
| `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Owner session |
| `GET/POST /workspaces`, `GET /workspaces/:id` | Workspaces |
| `GET/POST /agents`, `GET/PATCH /agents/:id` | Agents. Disable with `enabled: false` |
| `POST /agents/:id/test` | Test an agent on sample input (Next) |
| `GET /pipelines`, `GET /pipelines/:id` | Pipeline list and input schema |
| `POST /runs` | Start a run |
| `GET /runs?workspaceId=`, `GET /runs/:id` | Runs, with their steps |
| `POST /runs/:id/steps/:stepId/retry` | Retry one step |
| `POST /runs/:id/cancel` | Cancel a run |
| `GET /approvals?status=pending` | Approval inbox |
| `POST /approvals/:id/decision` | Body: `{ decision, note }` |
| `GET /artifacts?workspaceId=&kind=`, `GET /artifacts/:id` | Artifacts |
| `GET/POST/PATCH/DELETE /memories` | Memory |
| `GET /audit-events?limit=` | Audit log |
| `GET /runs/:id/events` | Live execution events (server-sent events) |
| `GET /executions?runId=`, `GET /executions/:id` | Agent executions (steps), with their tool and model calls |
| `GET /model-calls?runId=` | Model calls, with tokens, cost, and totals |

**Internal (worker only, service token, internal network)**

| Method and path | Purpose |
|---|---|
| `GET /internal/runs/:id/context` | Agent config snapshot and workspace memory slice |
| `POST /internal/steps`, `PATCH /internal/steps/:id` | Create and update steps (status, output, usage) |
| `POST /internal/artifacts` | Save an artifact |
| `POST /internal/approvals` | Open an approval gate |
| `POST /internal/runs/:id/status` | Update run status |
| `POST /internal/model-calls` | Record one model call: provider, model, tokens, cost, latency, status |
| `POST /internal/tool-calls` | Record one tool call: name, redacted input, output summary, status |
| `POST /internal/events` | Publish one execution event for live updates |

**Queues (BullMQ on Redis)**
- `runs`: jobs `start`, `resume`, `retry-step`, `cancel`.
- `media`: jobs for parts 7 to 9.
- `external`: jobs for part 6.

## Configuration

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Uses the `aistudio_app` role |
| `REDIS_URL` | Queue connection |
| `SESSION_SECRET` | Signs session cookies |
| `INTERNAL_SERVICE_TOKEN` | Checked on `/internal/*` |
| `OWNER_PASSWORD_HASH` | Set by a one-time CLI command |
| `PUBLIC_ORIGIN` | Used for CORS and cookie settings |

## Build steps

### Step 1: Scaffold

Create `api/` with NestJS, TypeScript, lint, and a `/health` route.

**Done when:** `GET /health` returns 200 locally and inside a container on the internal network.

### Step 2: Database access

Add one connection pool. Write one small repository per table, using raw SQL with parameters.

**Done when:** `GET /workspaces` returns rows from the database.

### Step 3: Seed workspaces and agents

Write a seed command that creates the three workspaces (`youtube`, `instagram`, `product`) and the predefined agents from [FEATURES.md](../FEATURES.md). Keep each agent's system prompt in `api/seed/agents/<name>.md`.

**Done when:** running the seed twice creates no duplicates.

### Step 4: Owner login

- A CLI command sets `OWNER_PASSWORD_HASH` (argon2).
- `POST /auth/login` sets an httpOnly, secure, same-site cookie.
- A guard protects every public route.

**Done when:** an unauthenticated request returns 401. After login, `GET /auth/me` returns the owner.

### Step 5: Validation and errors

Add DTO validation and one error shape: `{ error, code, message, fields? }`.

**Done when:** a bad body returns 400 with field-level messages.

### Step 6: Workspaces, agents, and pipelines

Agent create and update check that:
- the provider is configured,
- the model is in the model registry (part 3),
- every tool is on the server-side allowlist,
- the prompt is within the size limit.

**Done when:** an agent with an unknown tool is rejected with a field error.

### Step 7: Start a run

`POST /runs` creates the run as `queued`, sets `thread_id` to the run ID, and enqueues a `start` job.

**Done when:** the run appears with status `queued`, and a job exists in Redis.

### Step 8: Internal endpoints

Add the service-token guard to `/internal/*`. The worker can update run status, steps, and artifacts.

**Done when:** a call without the token returns 401. With the token, a step update is saved.

### Step 9: Approvals

- The worker opens a gate with `POST /internal/approvals`.
- `POST /approvals/:id/decision` records the decision, writes an audit event, and enqueues a `resume` job.

**Done when:** a decision moves the approval to `approved` and a resume job exists.

### Step 10: Cancel and retry

- `cancel` sets `cancel_requested` on the run. The worker checks it between steps (part 4).
- `retry-step` enqueues a `retry-step` job for that step only.

**Done when:** cancel marks the run for cancellation, and retry enqueues a job pointing at the correct step.

### Step 11: Memories with workspace scope

CRUD for memories. Every query filters by workspace.

**Done when:** a memory from workspace A never appears in a workspace B query, including by direct ID.

### Step 12: Audit trail

Write audit events for logins, approvals, agent edits, cancels, and external actions.

**Done when:** `GET /audit-events` shows them, and `aistudio_app` cannot update or delete them.

### Step 13: HTTPS entry point

Put a reverse proxy in front of the API and the UI, using a Tailscale HTTPS certificate.

**Done when:** the site loads at its Tailscale name from another device. The API port is not reachable from the LAN.

### Step 14: Live status stream

The worker posts events to `POST /internal/events`. The API publishes them on Redis pub/sub, and `GET /runs/:id/events` streams them to the browser as server-sent events. Keep `GET /runs/:id` working as a polling fallback.

**Done when:** a connected client receives step and model-turn events within a second, in order.

### Step 15: Execution history

Read-only endpoints for agent executions (steps), tool calls, and model calls, filtered by run. Include token and cost totals.

**Done when:** a finished run returns its executions, tool calls, model calls, and totals.

## Verification

- A curl script that logs in, starts a run, and checks the status endpoints (write it in step 7).
- Unit tests for the agent validation rules.
- A cross-workspace test for memories (step 11).

## Risks and open questions

- Session and CSRF handling. Use same-site cookies, and check the origin on writes.
- Never log tokens, session cookies, or request bodies that contain secrets.
- Confirm the login approach before step 4.

## Done when

- Steps 1 to 15 pass.
- The UI can do everything in the MVP column of FEATURES.md, using only these endpoints.
