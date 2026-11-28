# Part 4: LangGraph worker

**Status:** not started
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

## Verification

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
