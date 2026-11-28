# Glossary

**Status:** Draft. Add terms as they come up in the build.

**To reach Final:** Terms from the build are added, including the video editing terms. It stays a living document.

![Concept map](images/glossary-map.png)

Terms as this project uses them. Where a term has a database table, the table name is in code formatting.

**Agent.** A saved configuration: name, instructions, model settings, tools, memory scope, execution permissions, and output schema. Stored in `agents`. One agent can be used in many pipelines and workspaces.

**Agent execution.** One run of an agent inside a pipeline step. Recorded as a row in `steps`.

**Agent registry.** The set of all agent configurations, managed through the API and the Agents screens.

**Approval.** A pause in a run, opened at a gate, where a person approves or rejects what the system proposes. Stored in `approvals`.

**Approval policy.** A setting that says whether an action type needs approval, for one workspace or for all. Stored in `approval_policies`.

**Artifact.** A saved output: ideas, research, a script, a PRD, a ticket plan, a render. Stored in `artifacts`. Its structure is defined in [output-schemas.md](output-schemas.md).

**Artifact chunk.** A piece of an approved artifact, with its embedding, for retrieval. Stored in `artifact_chunks`.

**Asset.** A file held outside the database, such as footage or a render, with its checksum and where it lives. Stored in `assets`.

**Audit event.** An append-only record of a significant action: a login, a decision, an edit, an external action. Stored in `audit_events`.

**Brand profile.** Your voice, audience, do's and don'ts, and examples. Stored as memories of kind `brand`. Template: [templates/brand-profile.md](templates/brand-profile.md).

**Budget.** The spending limit for one run, in US dollars. Set on `runs.budget_usd`. A run stops when it would exceed its budget.

**Checkpoint.** A saved snapshot of a LangGraph thread, written after each step, so a run can resume after a restart. Stored by LangGraph in the `langgraph` schema, not in product tables.

**Cut plan.** A list of segments from source footage with in and out times, and the reason for each cut. Produced by the footage pipeline. Approved before rendering.

**External action.** Anything that changes something outside the app: creating ClickUp tasks, uploading to Drive, sending a notification. Recorded in `external_actions`. Always goes through a preview and, if the policy says so, an approval.

**Gate.** A point in a pipeline where the run waits for a human decision.

**Idempotency key.** A key derived from the run and step. It ensures a retry never creates the same external result twice.

**Integration.** A connection to a third-party service, with its credential reference and health. Stored in `integrations`.

**LangChain.js.** Open-source TypeScript library for model integrations, tools, structured output, loaders, and retrieval. Used selectively.

**LangGraph.js.** Open-source TypeScript library for building stateful agent workflows. The runtime for agents and pipelines.

**LangSmith.** A hosted tracing service. Not used in this project. See [ADR 0001](adr/0001-langchain-with-langgraph.md).

**Memory.** Information the system keeps for a workspace: brand notes, sources, feedback, decisions. Stored in `memories`. Each item links to the artifact it came from.

**Model call.** One request to a model provider, with tokens, cost, latency, and status. Stored in `model_calls`.

**Output schema.** The required structure of an agent's output. Enforced when the agent returns structured output.

**Pipeline.** An ordered workflow of agent steps, gates, and actions, such as the YouTube pipeline. Defined in code, with its metadata stored in `pipelines`.

**Preview.** What an external action will do, shown before it runs.

**Provider.** A model company or endpoint: Anthropic, OpenAI, Google Gemini, or an OpenAI-compatible endpoint.

**Quarantine.** A holding folder for files that failed validation or a malware scan. No worker can read it.

**Rework.** Sending a step back with a reviewer's note after a rejection. Limited to two reworks per gate.

**Run.** One execution of a pipeline for one input. Stored in `runs`. It is the workflow execution in the observability terms.

**Scratch.** Temporary working files for a job, on the local SSD. Deleted after the job.

**Skill.** A packaged set of instructions, optional scripts, and references in the open Agent Skills format. Planned for v2. See [v2/skill-engine.md](v2/skill-engine.md).

**Step.** One agent execution, or one action, inside a run. Stored in `steps`.

**Structured output.** A model response that must match a schema, validated by the worker.

**Thread.** A LangGraph conversation state for one run. The thread ID equals the run ID.

**Tool.** A function an agent can call: web search, reading YouTube data, reading memory. Each agent has an allowlist of tools.

**Tool call.** One use of a tool, with redacted input, an output summary, and status. Stored in `tool_calls`.

**Workspace.** One of the three dashboards: YouTube, Instagram, or Products. Stored in `workspaces`.
