# API reference

**Status:** Draft. Endpoint names match [build/02-api-nestjs.md](build/02-api-nestjs.md). Request and response shapes are the target for the first version and may change during the build. Update this file when they do.

**To reach Final:** Part 2 is built and the request and response shapes here match the real API, including the editing endpoints.

![Approval gate (sequence)](images/approval-gate.png)

## Conventions

- **Base path:** `/api/v1`.
- **Format:** JSON in and out. `Content-Type: application/json`.
- **IDs:** UUID strings.
- **Times:** ISO 8601 in UTC, for example `2026-11-28T14:05:00Z`.
- **Money:** decimal strings in US dollars, for example `"0.0342"`.
- **Authentication (owner):** a session cookie, set by `POST /auth/login`. It is `HttpOnly`, `Secure`, and `SameSite=Strict`.
- **CSRF:** writes require the request's `Origin` header to match the configured origin, and `SameSite` cookies do the rest.
- **Authentication (internal):** the worker and media worker send `X-Internal-Token`. These endpoints are reachable only on the internal Docker network.
- **Pagination:** `GET /runs` takes `limit` (default 50, maximum 200) and `cursor`, and returns `{ items, nextCursor }`, with `nextCursor` set to `null` at the end. Pass a returned `nextCursor` as `cursor` to get the next page. The short lists (workspaces, agents, pipelines) return a plain array.
- **Idempotency:** `POST /runs` and `POST /approvals/:id/decision` accept an `Idempotency-Key` header. Repeating the request with the same key returns the first result.

### Errors

Every error uses one shape:

```json
{
  "error": "validation_failed",
  "code": "AGENT_TOOL_NOT_ALLOWED",
  "message": "The tool 'clickup_create' is not on the server allowlist.",
  "fields": { "allowedTools": "Unknown tool: clickup_create" }
}
```

| HTTP status | Meaning |
|---|---|
| 400 | Invalid body or parameters. `fields` lists each problem |
| 401 | Not logged in, or the internal token is wrong |
| 403 | Logged in, but the action isn't allowed |
| 404 | Not found, or not in a workspace you can see |
| 409 | Conflict, for example cancelling a run that already finished |
| 422 | Valid request that the current state doesn't allow |
| 429 | Too many requests |
| 500 | Unexpected error. The response carries a `correlationId`, and the logs have the same one with the details |

## Auth

| Method | Path | Body | Response |
|---|---|---|---|
| `POST` | `/auth/login` | `{ "password": "..." }` | `{ "user": { "id", "role": "owner" } }` and a session cookie |
| `POST` | `/auth/logout` | none | `204` |
| `GET` | `/auth/me` | none | `{ "user": { ... } }` or `401` |

Login is rate-limited. Repeated failures lock the login for a short period and write an audit event.

## Workspaces

| Method | Path | Notes |
|---|---|---|
| `GET` | `/workspaces` | Returns `kind`, `title`, and counts of running runs and of approvals that can still be decided |
| `GET` | `/workspaces/:id` | Includes the workspace's pipelines and enabled agents |

## Agents

| Method | Path | Notes |
|---|---|---|
| `GET` | `/agents?workspaceId=` | Summaries |
| `POST` | `/agents` | Create. Validated as described below |
| `GET` | `/agents/:id` | Full configuration. Never includes secrets |
| `PATCH` | `/agents/:id` | Partial update. Set `enabled: false` to disable. Changes apply to new runs only |
| `POST` | `/agents/drafts` | Create with AI. Body `{ workspaceId, description }`. Queues a draft for the worker and returns `202` with `{ id }`. Uses the model picked in the sidebar, or the first `openrouter` model in `models.json` |
| `GET` | `/agents/drafts/:id` | `{ status }`: `pending`, `done` with `draft` (the create body without the workspace, permissions and provider options), or `failed` with `error`. Kept for an hour. Nothing is saved until `POST /agents` |
| `POST` | `/agents/:id/test` | Runs the agent on sample input without saving. Planned for Next |

**Create body.** Values are examples. Model IDs come from the registry in `worker/config/models.json`, and the output schema names come from [output-schemas.md](output-schemas.md).


```json
{
  "workspaceId": "8f0c3d2e-6a1b-4c7e-9d2f-1a2b3c4d5e6f",
  "name": "Scriptwriter",
  "purpose": "Writes a cited script outline and draft from an approved idea.",
  "systemPrompt": "You write scripts for ... (see agents.md)",
  "provider": "anthropic",
  "model": "claude-sonnet-4-5",
  "temperature": 0.4,
  "maxOutputTokens": 4096,
  "allowedTools": ["memory_read", "artifact_read"],
  "memoryScope": "workspace",
  "outputSchema": "script",
  "providerOptions": {},
  "executionPermissions": { "externalWrites": false, "network": false }
}
```

**Validation rules:**
- `provider` must be enabled and must have a key configured.
- `model` must appear in the model registry for that provider.
- Every entry in `allowedTools` must be on the server-side tool catalog.
- `outputSchema` must name a known schema.
- `temperature` is between 0 and 1. `maxOutputTokens` is between 1 and the model's limit.
- `providerOptions` keys must be on the allowlist for that provider.
- `systemPrompt` is at most 20,000 characters.

Any failure returns `400` with one entry per field in `fields`. A single failure keeps its own `code`; several together use `VALIDATION_FAILED`.

| Code | Field | Cause |
|---|---|---|
| `AGENT_PROVIDER_NOT_CONFIGURED` | `provider` | No API key for that provider |
| `AGENT_MODEL_NOT_ALLOWED` | `model` | Not in the registry for that provider |
| `AGENT_TOOL_NOT_ALLOWED` | `allowedTools` | A tool is not on the server allowlist |
| `AGENT_PROVIDER_OPTIONS_INVALID` | `providerOptions` | A key or value the provider doesn't allow |
| `WORKSPACE_NOT_FOUND` | `workspaceId` | No such workspace |

An agent name is unique inside its workspace: a clash returns `409` with `AGENT_NAME_TAKEN`. A `PATCH` checks only the fields it changes, so an agent can always be disabled.

### Model for all agents

The sidebar's model picker ([openrouter.md](openrouter.md)).

| Method | Path | Does |
|---|---|---|
| `GET` | `/models?tz=Asia/Kolkata` | `active` (the picked model or `null`), `configured` (OpenRouter has a key), `models` (the `openrouter` rows of `models.json`), `last` (model of the last successful call), and `today` and `month` totals (`calls`, `inputTokens`, `outputTokens`, `costUsd`) counted from midnight and the 1st in `tz` (default `UTC`) |
| `PUT` | `/models/active` | Body `{ "model": "anthropic/claude-sonnet-5.6" }`, or `{ "model": null }` for each agent's own. `400` with `AGENT_MODEL_NOT_ALLOWED` for a model not in the registry, `AGENT_PROVIDER_NOT_CONFIGURED` when `OPENROUTER_API_KEY` is not set. Audited as `model.active_changed`. Runs already started keep their model |

## Pipelines

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pipelines?workspaceId=` | The latest version of each: name, version, description, and input schema |
| `GET` | `/pipelines/:id` | Full definition summary, including the input schema |
| `POST` | `/pipelines` | Create a pipeline: `{ workspaceId, title, description?, inputs, steps }` |
| `PUT` | `/pipelines/:id` | Save a new version (same body without `workspaceId`). Returns the new row, which has its own `id` |

A pipeline is `{ id, workspaceId, name, title, version, description, inputSchema, inputs, steps }`. `inputSchema` is a JSON Schema. A field with `x-artifactKind` (such as `"script"`) takes the ID of an approved artifact of that kind, from any workspace. A built-in pipeline's graph lives in the worker, and its `inputs` and `steps` are `null`.

For a pipeline built in the app, `inputs` (1 to 10) are `{ label, kind, required, artifactKind? }` with `kind` one of `text`, `textarea`, `number`, `list`, `artifact`, and `steps` (1 to 12) are `{ agent, approve }`, with the agent by name. Each step reads the start form and every earlier output. `approve` adds a gate after the step. The last step always has one, because its output is saved as approved. The API turns this into the worker's items when it saves (`api/src/pipelines/compile.ts`), and a run keeps the version it started with.

| Failure | Status and code |
|---|---|
| Two fields with the same name, or an agent that is missing, disabled, or returns an output runs can't produce | `400` `PIPELINE_INVALID`, on that field |
| The name is taken in the workspace | `409` `PIPELINE_NAME_TAKEN` |
| Editing a version that is no longer the latest | `409` `PIPELINE_CHANGED` |
| Editing a built-in pipeline | `409` `PIPELINE_BUILT_IN` |

## Runs

| Method | Path | Notes |
|---|---|---|
| `POST` | `/runs` | Start a pipeline run |
| `GET` | `/runs?workspaceId=&status=` | List runs, newest first |
| `GET` | `/runs/:id` | The run with its steps, approvals, and totals |
| `GET` | `/runs/:id/events` | Server-sent events, see below |
| `POST` | `/runs/:id/steps/:stepId/retry` | Retry the step a failed run stopped at. Keeps earlier outputs |
| `POST` | `/runs/:id/cancel` | Request cancellation. The run stops at its next checkpoint |

**Start body:**

```json
{
  "pipelineId": "3b1f8a2c-0d9e-4f7a-8b6c-5d4e3f2a1b0c",
  "input": {
    "topic": "Home server backups for beginners",
    "competitors": ["https://www.youtube.com/@example-channel"],
    "targetMinutes": 10
  },
  "budgetUsd": "2.00"
}
```

The `input` object must match the pipeline's input schema, and the schema's defaults are filled in. `budgetUsd` is a decimal string, optional, and defaults to `DEFAULT_RUN_BUDGET_USD` (`2.00`). It must be above 0 and at most `MAX_RUN_BUDGET_USD` (`10.00`). When the input names an artifact, the run's saved `input` also gets a `topic`: that artifact's title, so lists can say what the run is about.

The run is created as `queued` with its ID as the LangGraph thread ID, and a `start` job is put on the `runs` queue. The response is the run as `GET /runs/:id` returns it, with status `201`.

| Failure | Status and code |
|---|---|
| No such pipeline | `400` `PIPELINE_NOT_FOUND`, field `pipelineId` |
| An agent of the pipeline was renamed, disabled or removed | `400` `PIPELINE_AGENT_UNAVAILABLE` |
| Input doesn't match the schema | `400` `RUN_INPUT_INVALID`, one field per problem under `input.` |
| Input names an artifact that is missing, of another kind, or not approved | `400` `RUN_INPUT_INVALID`, on that field |
| Budget out of range | `400` `RUN_BUDGET_INVALID` |
| Redis is down | `503` `QUEUE_UNAVAILABLE`. The run is saved as `failed`, so nothing waits on a job that was never queued |

Repeating a request with the same `Idempotency-Key` within a day returns the first response and starts nothing. A repeat while the first is still running returns `409` `IDEMPOTENCY_IN_PROGRESS`.

**Run response (abridged):**

```json
{
  "id": "c2d3e4f5-...",
  "status": "waiting_approval",
  "pipelineVersion": 1,
  "budgetUsd": "2.0000",
  "spentUsd": "0.1837",
  "steps": [
    { "id": "...", "position": 1, "name": "idea_researcher", "status": "done", "attempts": 1, "costUsd": "0.0412" },
    { "id": "...", "position": 2, "name": "competitor_analyst", "status": "waiting_approval", "attempts": 1, "costUsd": "0.0000" }
  ],
  "totals": { "modelCalls": 2, "toolCalls": 4, "inputTokens": 9120, "outputTokens": 2210 }
}
```

## Cancel and retry

Both answer `200` with the run, as `GET /runs/:id` returns it, and both write an audit event.

**`POST /runs/:id/cancel`** sets `cancelRequested` and enqueues a `cancel` job. A run that hasn't started, or is waiting at a gate, becomes `cancelled` as soon as the worker takes the job. A running run stops at its next checkpoint, so the status can stay `running` for a moment with `cancelRequested: true`. Asking again while it is active changes nothing and returns `200`.

**`POST /runs/:id/steps/:stepId/retry`** puts the failed step back in the queue and moves the run to `running` with its error cleared. The worker restarts from the checkpoint before that step, so earlier steps and their outputs stay as they were.

| Failure | Status and code |
|---|---|
| Cancelling a run that is `done`, `failed` or `cancelled` | `409` `RUN_FINISHED` |
| Run or step not found, or the step belongs to another run | `404` |
| Retrying when the run isn't `failed`, the step isn't `failed`, or it isn't the step the run stopped at | `422` `STEP_NOT_RETRYABLE` |
| Redis is down | `503` `QUEUE_UNAVAILABLE`. The change is undone so you can try again, and the audit log shows `run.cancel_reverted` or `run.step_retry_reverted` |

## Approvals

| Method | Path | Notes |
|---|---|---|
| `GET` | `/approvals?status=&workspaceId=&limit=` | The inbox. `limit` is 50 by default and 200 at most. Pending ones come oldest first, the rest newest first. `status=pending` lists only what can still be decided: an approval left behind by a run that is `done`, `failed` or `cancelled` is not in it, and comes back if a failed run is retried |
| `GET` | `/approvals/:id` | Includes the full `preview` |
| `POST` | `/approvals/:id/decision` | Body below |

A list item is `{ id, runId, stepId, stepName, workspaceId, workspaceTitle, pipelineName, runInput, runStatus, requestedAction, decision, note, choice, decidedBy, createdAt, decidedAt, previewText }`. `previewText` is the first 300 characters of the preview. The detail has `preview` in full instead.

**Decision body:**

```json
{ "decision": "approved", "note": "Use the second idea." }
```

`decision` is `approved` or `rejected`. A rejection needs a `note`. `choice` is optional: the option picked at a "pick one" gate. The worker passes the note to the step as reviewer input.

The response is `{ id, decision, note, choice, decidedAt, run: { id, status } }`. The run moves from `waiting_approval` back to `running`, an audit event `approval.decided` is written, and a `resume` job goes to the worker, all as one decision.

| Failure | Status and code |
|---|---|
| Rejection without a note | `400`, field `note` |
| Already decided | `409` `APPROVAL_ALREADY_DECIDED`. A repeat with the same `Idempotency-Key` gets the first result instead |
| The run is `done`, `failed` or `cancelled` | `422` `RUN_NOT_ACTIVE` |
| Redis is down | `503` `QUEUE_UNAVAILABLE`. The decision is undone so you can try again, and the audit log shows `approval.decision_reverted` |

## Artifacts

| Method | Path | Notes |
|---|---|---|
| `GET` | `/artifacts?workspaceId=&kind=&runId=&approved=&from=&to=&limit=&cursor=` | List, newest first, without content |
| `GET` | `/artifacts/:id` | Content, metadata, and sources |

Read-only: the worker writes artifacts through `/internal/artifacts`. The list returns `{ items, nextCursor }`. `limit` is 50 by default and 200 at most. `approved` is `true` or `false`. `from` is inclusive and `to` is exclusive. All filters are optional.

A list item is `{ id, workspaceId, workspaceTitle, runId, pipelineName, stepId, kind, title, approved, approvedAt, createdAt }`. An artifact has no title of its own, so `title` is the artifact's own `title` when its content has one (a script does), otherwise what the run was about (its `topic` or `idea`), otherwise its `kind`.

`GET /artifacts/:id` adds `content` (the structured output, as in [output-schemas.md](output-schemas.md)), `metadata`, `checksum`, `uri` (media only), and `sources`: the `sources` list inside the content, or `[]` when it has none. A missing artifact and a malformed ID both answer `404`.

### Instagram drafts

| Method | Path | Notes |
|---|---|---|
| `GET` | `/drafts` | Every hook, caption and call to action in the newest 100 `instagram_drafts` artifacts, newest set first |
| `PATCH` | `/drafts/:artifactId` | Body `{ kind, index, published }`. Records that you posted that draft yourself, or takes it back. The app never publishes |

A draft is `{ id, artifactId, kind, index, text, title, approved, publishedAt, createdAt }`. `kind` is `hook`, `caption` or `cta`, and `index` is its place in the artifact's list (always `0` for `cta`). `approved` is the artifact's. The mark is kept in the artifact's `metadata.published`, and marking twice keeps the first time. A draft that is not approved answers `422` `DRAFT_NOT_APPROVED`, and an unknown one `404`.

## Assets

| Method | Path | Notes |
|---|---|---|
| `GET` | `/assets?source=&limit=&cursor=` | Footage and renders, newest first. `source` is `drive`, `nas` or `render`. `limit` is 50 by default and 200 at most |

Read-only: the media worker records files through `/internal/assets`. The list returns `{ items, nextCursor }`. An item is `{ id, storageUri, mimeType, sizeBytes, source, rightsNote, retentionState, createdAt }`. `mimeType`, `sizeBytes` and `rightsNote` can be `null`.

## Memories

Every memory request names its workspace, and a memory is found only inside it. A memory from another workspace answers `404`, even by its ID (ME-04). Routes for one item take `workspaceId` as a query parameter.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/memories?workspaceId=&kind=&limit=` | List, newest first. `workspaceId` is required. `limit` is 200 by default and 500 at most |
| `POST` | `/memories` | Body `{ workspaceId, kind, content }`. Creates an item from the owner's text, with no source artifact |
| `GET` | `/memories/:id?workspaceId=` | One item |
| `PATCH` | `/memories/:id?workspaceId=` | Body `{ content?, kind? }`, at least one. Records `editedBy` and `updatedAt`. New text clears the item's embedding, so the indexer redoes it. An item can't move to another workspace |
| `DELETE` | `/memories/:id?workspaceId=` | `204`. Deletes the item, and leaves a tombstone in the audit log |

An item is `{ id, workspaceId, kind, content, source, sourceArtifactId, confidence, createdAt, updatedAt, editedBy, expiresAt }`. `kind` is `brand`, `fact`, `feedback` or `decision`. `source` is `owner`, or `artifact` when `sourceArtifactId` is set. `content` is trimmed and at most 5,000 characters.

Create, edit and delete each write an audit event (`memory.created`, `memory.updated`, `memory.deleted`). The tombstone is the delete event's `detail`: the workspace, the kind, the source artifact, when the item was created, and a SHA-256 of its text. The text itself is not kept, so deleting removes it from the system.

## Competitors

The YouTube channels you follow for ideas. Videos and their numbers are read from the database, where YouTube's answers are saved. YouTube is asked when an answer is missing, a day old, or refreshed.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/competitors?workspaceId=` | Saved channels by name: `{ id, channelId, title, handle, createdAt }`. Names older than a day are refreshed first |
| `GET` | `/competitors/search?q=` | Up to 5 channels for a name: `{ id, title, description }`. Uses one of YouTube's 100 searches a day |
| `POST` | `/competitors` | Body `{ workspaceId, channel }`. `channel` is an @handle, a channel ID or a youtube.com link. Adding a saved channel returns the saved one. At most 50 |
| `GET` | `/competitors/:id/videos?workspaceId=` | `{ channel, scores, savedAt, videos }`: the latest 50 uploads, and when they came from YouTube. `scores` says whether `YOUTUBE_SCORES` is on. If so, each video also has `boomScore`, `usualViews`, `viewsPerSubscriber`, `engagementRate` (each left out when it can't be worked out) and `stillGrowing`, and the biggest boom comes first. If not, the most viewed does |
| `POST` | `/competitors/refresh` | Body `{ workspaceId }`. Asks YouTube about every saved channel and liked video, and saves the answers. `204`, or `422` naming what could not be read: that keeps its saved answer |
| `DELETE` | `/competitors/:id?workspaceId=` | `204` |

`400` with `CHANNEL_INVALID`, `CHANNEL_NOT_FOUND` or `COMPETITOR_LIMIT` is about the channel you gave. `422` `YOUTUBE_NOT_CONFIGURED` means there is no key, and `422` `YOUTUBE_FAILED` carries YouTube's own reason. Adding and removing write `competitor.added` and `competitor.removed` audit events.

## Liked videos

Single videos you want to make ideas from later. Their titles and numbers are kept the same way as a channel's.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/liked-videos?workspaceId=` | `{ scores, savedAt, videos }`, with the same figures and order as a channel's videos, plus `likedId`, `note`, `likedAt`, `channelTitle` and `subscriberCount`. A video YouTube no longer shows has `unavailable: true` and no figures |
| `POST` | `/liked-videos` | Body `{ workspaceId, video }`. `video` is a YouTube link or an 11-character ID. Adding a saved video returns the saved one. At most 100 |
| `PATCH` | `/liked-videos/:id` | Body `{ workspaceId, note }`, at most 200 characters |
| `DELETE` | `/liked-videos/:id?workspaceId=` | `204` |

`400` with `VIDEO_INVALID`, `VIDEO_NOT_FOUND` or `LIKED_LIMIT` is about the video you gave. Audit events: `liked_video.added` and `liked_video.removed`.

## Execution history and debugging

| Method | Path | Notes |
|---|---|---|
| `GET` | `/executions?runId=` | Agent executions (steps), with their tool calls and model calls |
| `GET` | `/executions/:id` | One execution, with prompt metadata (hash and size, never the prompt) |
| `GET` | `/model-calls?runId=` | Model calls with tokens, cost, and totals |
| `GET` | `/audit-events?action=&from=&to=&limit=&cursor=` | Audit log, newest first. See below |

`runId` is required on the first and third, and an unknown run is `404`. They are read-only.

**`GET /executions?runId=`** returns `{ executions, unassigned, totals }`. An execution is a step: `{ id, runId, position, name, agentId, agentName, status, attempts, provider, model, inputTokens, outputTokens, costUsd, error, startedAt, finishedAt, durationMs, modelCalls, toolCalls }`, in step order. `unassigned` holds calls that belong to no step. `GET /executions/:id` is one execution with its `input` and `output` added, which the list leaves out because they can be long.

A **model call** is `{ id, stepId, provider, model, inputTokens, outputTokens, costUsd, latencyMs, status, errorClass, attempt, promptHash, promptChars, createdAt }`. The prompt is never stored: only its hash and size. A **tool call** is `{ id, stepId, toolName, inputRedacted, outputSummary, status, error, durationMs, createdAt }`.

**`totals`** are summed from the model calls, which are the record of spend: `{ calls, inputTokens, outputTokens, costUsd, errors, byProvider, byStep }`. Each entry in `byProvider` and `byStep` (with the step's `name`) has the same five figures. `costUsd` is a string with four decimals. `GET /model-calls?runId=` returns `{ items, totals }` with the same totals.

### Audit log

`GET /audit-events` returns `{ items, nextCursor }`. `limit` is 50 by default and 200 at most. Pass a returned `nextCursor` as `cursor` for the next, older page. `from` is inclusive and `to` is exclusive; both take a date or a date and time. `action` matches that action exactly, or every action under it: `approval` returns `approval.decided` and `approval.decision_reverted`.

An item is `{ id, createdAt, actor, action, target, outcome, detail, correlationId }`. `id` is a string. `target` is the ID of what the action touched. `detail` holds facts such as the workspace and the names of changed fields. It never holds a prompt, a memory's text, a request body or a secret.

There is no route that changes or deletes an event, and the application's database role has no `UPDATE`, `DELETE` or `TRUNCATE` on the table. Each event is written in the same transaction as the change it records, apart from login attempts and external actions, which are written right after.

| Action | Written when | `outcome` |
|---|---|---|
| `auth.login` | A login attempt | `success`, `failure`, or `locked` after the fifth failure |
| `approval.decided` | The owner decides a gate | `approved` or `rejected` |
| `approval.decision_reverted` | The resume job could not be queued | `queue_unavailable` |
| `run.cancel_requested`, `run.cancel_reverted` | A cancel, and its undo | `requested`, `queue_unavailable` |
| `run.step_retry_requested`, `run.step_retry_reverted` | A step retry, and its undo | `requested`, `queue_unavailable` |
| `agent.created`, `agent.updated` | An agent is created or edited. `detail.changed` lists the fields | `created`, `updated` |
| `memory.created`, `memory.updated`, `memory.deleted` | A memory item changes. The delete event is the tombstone | `created`, `updated`, `deleted` |
| `draft.published`, `draft.unpublished` | An Instagram draft is marked as posted, or the mark is taken back. `target` is the artifact and `detail.draft` the entry, such as `hook:1` | `published`, `unpublished` |
| `external_action.sent` | A call to the outside world finished. `detail` has the provider, action type and key | `succeeded` or `failed` |

Policy changes will be audited when `PATCH /approval-policies/:id` is built.

## External actions

| Method | Path | Notes |
|---|---|---|
| `GET` | `/external-actions?runId=&status=` | Status, approval link, and external ID |
| `GET` | `/external-actions/:id` | Request preview and response |

Creating or changing an external action happens inside a run. There is no public endpoint for it.

## Integrations

The owner's side of the connected accounts. The Settings screen uses these. Writes need the app's `Origin`, like every write.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/integrations` | `[{ id, name, health, reason?, authorize, canTest, hasClient?, hint }]` for `youtube_analytics`, `google_drive`, `clickup`, `notifications` and `vidiq`. `health` is `healthy`, `needs_reauth`, `configured`, `error`, `not_set_up` or `unknown`. `authorize` is `app` (the button works here), `n8n` (the credential is in n8n) or `env` (a key in `.env`) |
| `POST` | `/integrations/:id/authorize` | `google_drive` or `youtube_analytics`. `{ clientId, clientSecret }`, or `{}` when `hasClient` is true (the YouTube client is in `.env`, which wins over the body). Saves them encrypted for ten minutes and answers `{ url, redirectUri }`: the consent address to open, and the redirect address to register in Google Cloud. `422` if `DRIVE_CREDENTIALS_FILE` and `DRIVE_CREDENTIAL_KEY` are not set on the API, or there is no client |
| `GET` | `/integrations/:id/callback` | Where Google sends the browser (`code`, `state`). The `SameSite=Strict` cookie is missing on that first visit, so it answers a page that loads the same address once more (`again=1`). That one needs the owner's cookie and a state that matches, once. Saves the refresh token, encrypted, in `DRIVE_CREDENTIALS_FILE` (YouTube: `youtube.enc` in the same folder), marks the account healthy, audits `integration.authorized`, and answers `303` to `/settings?integration=:id&status=` with `ok`, `denied`, `state`, `exchange`, `no_refresh_token` or `config` |
| `POST` | `/integrations/:id/test` | `google_drive` and `youtube_analytics` ask Google for an access token with the saved refresh token and answer `{ ok, message, health? }`, updating the stored health. `vidiq` reads the credit balance, which is free, and stores nothing. The others answer that they are checked when used |
| `GET` | `/youtube/analytics` | `{ connected: false }` before the sign-in. Then `{ connected: true, channel, days: [{ day, views }], subscribers, views, watchHours, revenue, topVideos, latest }` for 28 days. `latest` is the five newest public videos with `publishedAt` and their live, all-time views. Each figure is `{ value, change }`, with `change` in percent or null. `subscribers` is null when hidden, `revenue` when there is none. `422` with `YOUTUBE_NEEDS_REAUTH` or `YOUTUBE_FAILED` |

ClickUp and notifications can't be authorized here: their credentials are in n8n (part 6). Their health comes from the last external action of that provider.

## Approval policies and settings

| Method | Path | Notes |
|---|---|---|
| `GET` | `/settings` | `{ providers, approvalPolicies, budgets }`, read-only. `providers` is `[{ id, configured }]`: whether a key is set, never the key. `approvalPolicies` is `[{ id, actionType, requiresApproval, workspaceTitle }]`, where a `null` workspace is the default for all of them. `budgets` is `{ defaultRunUsd, maxRunUsd }`, as decimal strings |
| `PATCH` | `/approval-policies/:id` | Change `requiresApproval`. Audited. Not built yet |

## Events

`GET /runs/:id/events` streams server-sent events. Each event has a `type`, a `runId`, a `stepId` when relevant, a `sequence` number, and a `createdAt` time. Clients use `sequence` to detect gaps, and they can reconnect with `Last-Event-ID`.

The stream needs the owner's cookie, like any other route, and answers `404` for an unknown run. The frame is `id: <sequence>`, `event: <type>` and `data: <the event as JSON, with the worker's payload under data>`. The first event of a run has sequence 1.

- **Replay.** The last 500 events of a run are kept in Redis for 24 hours. A client that reconnects with `Last-Event-ID: n` gets every event after `n` first, then live ones, each once and in order. A client with no `Last-Event-ID` gets the whole kept history. If a run had more than 500 events, the oldest are gone and the first sequence the client sees is above 1, which is how it can tell.
- **Heartbeat.** A comment line (`: keep-alive`) every 25 seconds, so a proxy doesn't close a quiet connection. Browsers' `EventSource` ignores it.
- **Closing.** The stream stays open when the run finishes. The client closes it once it sees the run's last status. `GET /runs/:id` is the polling fallback.
- **Source.** The worker posts events to `POST /internal/events`. The API numbers them, so a client sees them in the order the worker sent them.

| Event type | When |
|---|---|
| `run.status_changed` | The run moves to a new status |
| `step.started` | A step begins |
| `step.finished` | A step ends with `done`, `failed`, or `skipped` |
| `model.turn` | A model call finishes, with tokens and cost |
| `tool.called` | A tool call finishes, with its name and status |
| `approval.opened` | A gate is waiting |
| `approval.decided` | A gate was decided |
| `artifact.created` | An artifact was saved |
| `budget.warning` | Spend passes 80 percent of the budget |
| `run.failed` | The run failed, with the reason |

## Internal endpoints

These are for the worker and the media worker only. They require `X-Internal-Token` and take no cookie and no `Origin`. The owner's cookie doesn't open them, and the token doesn't open the owner's routes. While `INTERNAL_SERVICE_TOKEN` is unset they answer `401` to everyone. The reverse proxy must not route `/internal` (part 2, step 13). The worker's typed client is `worker/src/api.ts`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/internal/runs/:id/context` | The run, its pipeline, the budget, the agents as they were when the run started, and the workspace's memory slice |
| `GET` | `/internal/runs/:id/flags` | `{ cancelRequested, spentUsd }`. `spentUsd` is the sum of the run's model calls |
| `GET` | `/internal/runs?status=running` | `{ ids }`, for crash recovery |
| `POST` | `/internal/runs/:id/status` | `{ status, error?, reason? }`. `done` and `cancelled` are final: a later update changes nothing and still answers `204`. `failed` is not final, because retrying a step runs the run again |
| `POST` | `/internal/steps` | Create a step, or get the existing one: idempotent on `(runId, position)`. Returns `{ id }` |
| `PATCH` | `/internal/steps/:id` | Update status, output, usage, or error. `startedAt` and `finishedAt` follow from the status |
| `POST` | `/internal/artifacts` | Save an artifact (`runId`, `stepId?`, `kind`, `content`). Returns `{ id }`. Bodies up to 2 MB |
| `GET` | `/internal/artifacts/:id` | `{ id, kind, content, approved, workspaceId }` |
| `PATCH` | `/internal/artifacts/:id` | `{ approved: true }`. Nothing else is accepted |
| `POST` | `/internal/approvals` | Open a gate. Idempotent on `key`: returns `{ id, created }` |
| `POST` | `/internal/model-calls` | Record one model attempt. Adds its cost to the run's spend |
| `POST` | `/internal/tool-calls` | Record one tool call. Secret-looking keys in the input are masked again here |
| `POST` | `/internal/events` | Publish one event: it gets a per-run sequence number, goes on a capped Redis list, and is published for live subscribers |
| `POST` | `/internal/external-actions` | Create or update an external action record |
| `POST` | `/internal/clickup/tasks` | `{ runId, stepId?, approvalId?, tasks }`. The ticket plan as ClickUp tasks (`ref`, `name`, `description?`, `parentRef?`, `points?`, `tags?`; refs unique, a parent is a task without a parent). With the `clickup.create_tasks` policy on and no approval given, answers `{ status: 'needs_approval' }` and writes nothing. With an approved `approvalId` for this run it sends once per run, step and batch, and answers `{ status: 'done' \| 'partial', listId, results, error? }`. Calling again sends only the tasks that failed. A policy-off workspace needs no `approvalId`. `403` for an approval that is pending, rejected or another run's. `422` with the reason when n8n or `CLICKUP_LIST_ID` is not set |
| `POST` | `/internal/youtube/read` | `{ runId, input: { channel?, videos?, maxVideos? } }`, for the agents' `youtube_read`. Counts against the run's `YOUTUBE_RUN_UNITS`. `422` with the reason when YouTube can't be read |
| `POST` | `/internal/vidiq/read` | `{ runId, input }`, where `input` is `{ tool: 'keywords', keyword, mode? }`, `{ tool: 'outliers', keyword, contentType? }` or `{ tool: 'title_score', title, contentType? }`. Counts against the run's `VIDIQ_RUN_CREDITS`. `422` `VIDIQ_NOT_CONFIGURED` or `VIDIQ_FAILED` with the reason |
| `POST` | `/internal/assets` | `{ source, sourceRef, storageUri, mimeType?, sizeBytes, sha256 }`. Answers `{ id }`. Idempotent on `source` + `sourceRef` + `sha256` (migration 011): a retry returns the same row, and an edited Drive file is a new one |
| `POST` | `/internal/integrations/google_drive/health` | `{ health: 'healthy' \| 'needs_reauth', reason? }`, from the media worker. Updates `integrations`. Sends one notification through n8n when it turns to `needs_reauth`, and another only after it has been healthy and failed again. `204` |

Calls that return nothing answer `204`. A reference to a row that doesn't exist (a bad `runId` or `stepId`) returns `400` `REFERENCE_NOT_FOUND`. Model and tool calls aren't deduplicated: a retry after a lost response records the call twice.

**Agent snapshot.** `POST /runs` stores the enabled agents' settings on the run. Editing an agent later changes new runs only.

## Health

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness. Returns `200` if the process is up |
| `GET` | `/health/ready` | Readiness. Checks the database and Redis, and returns `503` if either is down |

Health endpoints don't reveal configuration or versions beyond the service name and status.
