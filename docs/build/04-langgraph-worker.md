# Part 4: LangGraph worker

**Status:** in progress (2026-11-29). The engine is built in `worker/src/`. 35 new tests pass with a fake API and a fake model (`cd worker && npm test`). It also runs end to end against the real API, Postgres (`langgraph` schema, `aistudio_worker` role) and Redis: `worker/scripts/e2e-worker.ts` is the real worker process with a scripted model, and `worker/scripts/e2e-driver.mjs` plays the owner through the public API (see "Verification"). That run covers both pipelines, approve and one rework, budget, cancel, the ordered event stream, step and model-call totals, and a real kill and restart of the worker. Steps 1 to 17 are done. A real Anthropic key was added on 2026-11-29, and both pipelines ran end to end with real models: the YouTube run (approve, one rework, approved script) cost $0.83 and the product run (three gates, 16 tickets) cost $0.70, with no failed model calls. The real model found three problems the fakes could not, all fixed: Claude 5 rejects `temperature` (not sent to Anthropic now), rejects forced tool choice (structured output uses Anthropic's `jsonSchema` method), and a step that succeeded on retry kept its old error text (the API clears it). One rework attempt returned output that failed the schema twice, and a retry passed. The error now names the failed rules. Still open:
- **Research tools:** `web_search`, `web_fetch`, `youtube_read` and `transcript_read` wait for the integrations. Agents that list them run without them (the step input records `toolsUnavailable`), so the research is the model's own knowledge, and it says so.
- **Not started:** a `worker` service in `docker-compose.yml`, and pruning checkpoints after 30 days.
- **Part 2 gap:** `GET /artifacts` (listed in [api.md](../api.md)) is not built, so the end-to-end driver checks the approved artifact in SQL.

**Service:** `worker` (TypeScript, LangGraph.js, with LangChain.js utilities)
**Features:** RN-01 to RN-06, AP-01 and AP-02 (engine side), ME-01, ME-02, ME-04, OB-01 to OB-06 (execution history and live updates), NF-03, NF-04
**Decision:** [ADR 0001](../adr/0001-langchain-with-langgraph.md)

![LangGraph worker internals](../images/worker-internals.png)

## Purpose

Run agents and pipelines as LangGraph graphs. Build each agent's graph from its configuration, not from code. Pause at approval gates, resume on a decision, rework on rejection, stop on budget or cancel, recover after a restart, and stream execution events.

## Scope

**In:** the BullMQ consumer for the `runs` queue, the graph builder for agent configurations, the agent loop with tools, gates, rework, budget, cancel, retry, recovery, the checkpointer, execution events, the YouTube pipeline (FLOWS Flow 1), and the product pipeline up to ticket plan approval (FLOWS Flow 3).
**Out:** the LLM layer (part 3), the API (part 2), ClickUp and Drive actions (parts 6 and 8), video rendering (part 9), skill tools (v2).

## Depends on

- Part 1: `aistudio_worker` role, the `langgraph` schema, and migrations `002` to `005`.
- Part 2: internal endpoints, the `runs` queue, and the event stream.
- Part 3: the LLM layer.

## Key decisions

- **Agents are configuration.** `buildAgentGraph(agentConfig)` builds the graph for any agent from its registry entry: instructions, model settings, tools, skills, output schema, and execution permissions. No agent has its own code path. Pipelines are the only code, and they call `buildAgentGraph` for each agent they use.
- **Pipelines are code.** Each pipeline is a TypeScript graph in `worker/src/pipelines/`. The `pipelines` table stores its name, version, and input schema for the UI. Each run records the pipeline version it started with.
- **The agent loop is ours.** Each agent graph has an agent node that calls the model, a tools node that runs the tool calls, and a check node that decides whether to loop. Budget, cancel, and turn limits are checked in these nodes. Use the prebuilt agent helper only if its current API gives these checks.
- **Checkpointer:** `@langchain/langgraph-checkpoint-postgres`, in the `langgraph` schema, using the `aistudio_worker` role.
- **Verified APIs (2026-11-28):** `interrupt()` with `Command` resume, the `retryPolicy` option on `addNode`, and `PostgresSaver.fromConnString` with `setup()`. See part 3 for the package versions.
- **Thread ID** equals the run ID.
- **Observability is ours.** Callbacks write model calls, tool calls, and step events to our tables through the internal endpoints. LangSmith is not used.
- **Product records** are written only through the API's internal endpoints.

## State

`RunState` holds:
- `runId`, `workspaceId`, `pipelineVersion`, `input`
- `stepArtifacts`: map of step name to artifact ID
- `currentGate`
- `reworkCount`: per gate
- `budget`: `{ limitUsd, spentUsd }`
- `cancelRequested`
- `turns`: count of model turns in the current agent step
- `error`

Large text stays out of state. Store artifact IDs and short summaries only.

## Node types

- **`agentStep(agentId)`:** load the agent configuration from the API. Build the graph with `buildAgentGraph`. The prompt holds the instructions, the brand memories, and any reviewer note from a rework. The loop calls the model, runs tools, and stops at the turn limit, a final answer, or a structured output. Save the output as an artifact, and record each model and tool call.
- **`gate(gateKey)`:** open the approval through the API, then call `interrupt()` with the preview.
- **`persistFinal`:** mark the final artifact as approved.
- **`notify`:** does nothing until part 6.
- **`actExternal`:** added in parts 6 and 8.

## Build steps

### Step 1: Packages and checkpointer

Install LangGraph.js and the Postgres checkpointer. Build a two-node graph with `PostgresSaver`. Call `setup()` once.

**Done when:** a run creates tables in the `langgraph` schema, and nothing is created in `public`.

### Step 2: Queue consumer

A BullMQ worker reads the `runs` queue. The `start` job creates the thread and invokes the graph.

**Done when:** a job from the API moves the run to `running` and then to `done`, using a dummy node.

### Step 3: Internal client

A typed HTTP client for the internal endpoints, with retries. It covers steps, artifacts, approvals, model calls, tool calls, and events.

**Done when:** step status changes appear in the API.

### Step 4: Graph builder with a fake model

Write `buildAgentGraph(agentConfig)` and run it with a fake chat model.

**Done when:** two different agent configurations produce two different graphs from the same code, and neither configuration has its own code path.

### Step 5: Agent loop with a tool

Add one native TypeScript tool. The fake model asks for it, the tools node runs it, and the model gets the result.

**Done when:** the run creates one `tool_calls` row with the tool's name, redacted input, output summary, and duration.

### Step 6: Real model

Switch the fake model for the LLM layer (part 3).

**Done when:** a short real run creates an artifact, and the step and its model call record tokens and cost.

### Step 7: Gates and resume

- `gate` opens an approval and pauses the run in `waiting_approval`.
- The `resume` job carries the decision. The worker resumes the thread with it.

Check the `interrupt` and resume API in the installed LangGraph.js version before you write this step.

**Done when:** a test script shows the pause, the resume, and the continuation.

### Step 8: Rework loop

On reject, rerun the step with the reviewer note, and increase `reworkCount`. After 2 reworks, the run waits for a human choice: approve the latest output, or cancel.

**Done when:** tests cover approve, one reject, two rejects, and the forced choice.

### Step 9: Budget

Before each model call, compare the remaining budget with the worst-case cost (part 3, step 14). If the budget is exceeded, stop the run as `failed` with reason `budget`.

**Done when:** a run with a low budget stops at the expected step.

### Step 10: Cancel

The API sets `cancelRequested`. The graph checks it between nodes and before each model call.

**Done when:** a cancel during a step stops the run within one step.

### Step 11: Retry policy

Use a node retry policy: 3 attempts with backoff. After that, mark the step `failed`, store the error and the retry count, and mark the run `failed`.

Check the retry-policy API in the installed version.

**Done when:** a forced error retries 3 times, the step records the count, and the run fails.

### Step 12: Execution events

Emit events for step start and end, model turns, tool calls, approval opened and decided, and errors. Post them to the internal events endpoint, which publishes them for the API's live stream.

**Done when:** a client connected to the run's event stream sees the events in order during a run.

### Step 13: Crash recovery

On worker start, re-queue runs that are still `running`. LangGraph resumes each one from its last checkpoint.

**Done when:** killing the worker mid-step and restarting it finishes the run without rerunning earlier steps.

### Step 14: YouTube pipeline

Build FLOWS Flow 1 as a graph, using `buildAgentGraph` for each agent.

**Done when:** an end-to-end run with a real model produces ideas, a pick, research, a script, and an approved script.

### Step 15: Product pipeline

Build FLOWS Flow 3 up to Gate 3. Skip the ClickUp step for now.

**Done when:** the ticket plan artifact is saved after approval.

### Step 16: Memory scope

Load only the brand memories and research memories of the run's workspace, capped in size.

**Done when:** a test proves that a memory from another workspace never reaches the prompt.

### Step 17: Observability check

Every run must have a workflow record (the run), agent records (steps), model calls, tool calls, approval events, and error and retry counts.

**Done when:** a failed run shows all of these in the API, and the totals match the model call records.

## What was built, and what differs from the plan above

| File | Role |
|---|---|
| `src/agent.ts` | `buildAgentGraph(config, deps)`: `agent`, `tools`, `check` and, when the config has an output schema, `structure`. A config with no tools skips the loop, one with no schema skips `structure` |
| `src/pipeline.ts` | `buildPipeline(def, deps, checkpointer)`: node types `intake`, `agent`, `gate`, `persistFinal`, `notify`, plus rework, retry, cancel and budget |
| `src/pipelines/` | The two definitions, as ordered lists of those node types |
| `src/runner.ts` | `start`, `resume`, `retryStep`, `cancel`, `recover`. Sets the run status after the graph stops |
| `src/api.ts` | `InternalApi` (the only door to product data), and `HttpApi` with retries |
| `src/queue.ts`, `src/main.ts` | BullMQ consumer for `runs`, and startup (LangSmith check, checkpointer, recovery) |
| `src/schemas.ts`, `memory.ts`, `tools.ts` | Zod versions of the output schemas, memory scope, native tools |

Decisions made while building:

- **Node retries skip model errors.** `callModel` already retries rate limits and overload 3 times, so a node retry on top would multiply the spend (3 x 3 calls). The node policy (3 attempts, doubling backoff) retries everything else: a failing API call, a tool error. A model error that survives `callModel` fails the step, and the owner can retry it (`retry-step`).
- **A step's cost and tokens add up across its retries**, so the step total matches the model call records.
- **Position numbers make replays safe.** Each step takes `nextPosition` from the state, and `POST /internal/steps` is idempotent on `(runId, position)`. A node that runs again after a crash or retry gets the same step row back. A rework gets a new position, so rejected attempts stay visible.
- **Gates are idempotent before `interrupt()`**: the approval key is `runId:gate:reworkCount`, and `forced` for the forced choice. On resume the node runs again from its top, finds the approval already open, and does not emit `approval.opened` twice.
- **The paused check looks at interrupts.** After a second `interrupt()` in the same node (the forced choice), `getState().next` is empty even though the run is paused. The runner checks the invoke result and the task interrupts too. Without that the run was reported `done`. A test covers it.
- **`CREATE` on the database for the worker role.** `PostgresSaver.setup()` runs `CREATE SCHEMA IF NOT EXISTS`, and Postgres checks the database privilege before it checks whether the schema exists. `db/grants.sql` now grants `CREATE ON DATABASE` to `aistudio_worker`. The role still cannot read `public` (`db/verify.sql` checks this).
- **Pipeline names** match the seeded rows: `youtube.ideas_to_script` and `product.idea_to_tickets`. Agents are looked up by their seeded name (`Idea Researcher`).
- **Memory kinds:** `brand`, `fact` (research sources) and `feedback`, brand first, 6,000 characters at most. `feedback` is in because AGENTS.md says the writers read it.
- **The product pipeline saves `ticket_batch`** (the kind in output-schemas.md), not `ticket_plan`.
- **Picking an idea** (Gate 1 of the YouTube flow) travels as `decision.choice` on the resume job, and the next agent's prompt includes it.
- **A resume job names its approval.** BullMQ delivers a job again if a worker dies holding it. After a restart the run may already be at the next gate, and the old decision would answer a gate the owner never saw. The job carries `approvalId`, and `Runner.resume` drops it unless the thread is waiting on exactly that approval. The end-to-end run kills the worker while a `resume` job is active and checks that the re-delivered job is dropped with gate 2 still open.
- **A `start` job delivered twice continues the thread.** If the thread already has checkpoints, `start` runs it from the checkpoint instead of from the first node.
- **Gates name the step they review** (`stepId` on `POST /internal/approvals`), so the approval inbox shows the step.
- **The product intake maps the run input to the brief.** The pipeline's input is `idea`, `targetUsers`, `constraints`, `existingStack` (all text). `briefFromInput` turns it into a `brief`: the first sentence is the working name, and long text is cut to the brief's limits. The first version parsed the input as a brief directly and would have failed every product run.
- **Not built:** `load_context` as a node (memories reach every agent through its prompt) and `actExternal` (parts 6 and 8).

## Contract with part 2

The worker calls these. `worker/src/api.ts` is the typed source. Part 2 has implemented all of it (`api/src/internal/`, `api/src/approvals/approvals.service.ts`), and the end-to-end run checks the two together. The rows marked new are not in [api.md](../api.md) yet.

| Endpoint | What the worker needs |
|---|---|
| `GET /internal/runs/:id/context` | `{ workspaceId, pipeline: { name, version }, input, budgetUsd, agents: { [agentName]: AgentConfig }, memories: [{ id, workspaceId, kind, content }] }`. `AgentConfig` is in `worker/src/types.ts` |
| `POST /internal/steps` | Idempotent on `(runId, position)`. Returns `{ id }` |
| `PATCH /internal/steps/:id` | `status`, `output`, `attempts`, `provider`, `model`, `inputTokens`, `outputTokens`, `costUsd`, `error` |
| `POST /internal/approvals` | Idempotent on `key`. Returns `{ id, created }` |
| `POST /internal/runs/:id/status` | `{ status, error?, reason?: 'budget' \| 'error' }` |
| `POST /internal/model-calls`, `/tool-calls`, `/events` | `runId` and `stepId` added to the records in `src/llm/types.ts` and `src/api.ts` |
| `GET /internal/runs/:id/flags` (new) | `{ cancelRequested, spentUsd }`. `spentUsd` is the sum of `model_calls`, so the budget guard sees spend from earlier attempts and earlier steps |
| `GET /internal/runs?status=running` (new) | `{ ids }`, for crash recovery |
| `GET /internal/artifacts/:id`, `PATCH /internal/artifacts/:id` (new) | Read content. `{ approved: true }` for `persistFinal` |
| **queue** `runs` | Jobs `start` `{ runId }`, `resume` `{ runId, approvalId, decision: { decision: 'approved' \| 'rejected', note?, choice? } }`, `retry-step` `{ runId }`, `cancel` `{ runId }` |

The API sets `cancel_requested` on cancel and also enqueues `cancel`. A run waiting at a gate is set to `cancelled` by the worker, and a late `resume` for it stops at the first node.

## Verification

- `cd worker && npm test`: graph and runner tests with an in-memory checkpointer, a fake model and a fake API.
- `npm run build`, then `dist/scripts/verify-docker.js` in a container on the compose network (`DATABASE_URL` for `aistudio_worker`, `REDIS_URL`): checkpoint tables in `langgraph`, a start and resume through BullMQ, recovery from a second process, all with the fake API.
- **End to end with the real API.** Build the API image and run it on the compose network with its own `INTERNAL_SERVICE_TOKEN`, `SESSION_SECRET` and an argon2 `OWNER_PASSWORD_HASH`. Run `dist/scripts/e2e-worker.js` in a second container with `API_URL`, and then `OWNER_PASSWORD=... node worker/scripts/e2e-driver.mjs`. With `PRODUCT=1` it runs the product pipeline. With `CRASH=1` (and the worker started with `E2E_DELAY_MS=2500`) it kills the worker mid-step and restarts it. The runs it creates have topics starting `E2E:`, and they, and their checkpoints, should be deleted afterwards. Run on 2026-11-29: all checks pass.
- Graph tests with an in-memory checkpointer and a fake model.
- Scenario scripts for approve, reject, budget, cancel, and crash recovery.
- A manual run of each pipeline.
- A check that the worker refuses to start with LangSmith variables set (part 3, step 2).

## Risks and open questions

- LangGraph.js and LangChain.js APIs change. Pin the versions, and check the interrupt, resume, retry, and callback APIs in those versions before you rely on them.
- Checkpoint tables grow. Prune checkpoints for finished runs after 30 days.
- Keep the graph builder generic. If a pipeline needs special handling, add a node type, not an agent-specific branch.

## Done when

- Steps 1 to 17 pass.
- Both MVP pipelines run end to end with approvals, rework, budget, cancel, recovery, and a complete execution record.
