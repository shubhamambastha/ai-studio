# AI Studio: Features

This document lists what the system does, by feature ID. The UI, the NestJS API, and the LangGraph workflows are all built from it. Flows that use these features are in [FLOWS.md](FLOWS.md).

**Status key**
- **MVP:** build first.
- **Next:** build after the MVP works end to end.
- **Later:** phase 2 or beyond.

The MVP scope is proposed, not yet confirmed. See the open decisions in the [README](../README.md).

![Roadmap and scope](images/roadmap.png)

## Platform

| ID | Feature | Status | Notes |
|---|---|---|---|
| PL-01 | Single-owner login, with MFA where available | MVP | No multi-user accounts yet |
| PL-02 | Access only over Tailscale | MVP | No public ports |
| PL-03 | Workspace switcher: YouTube, Instagram, Products | MVP | Each workspace has its own agents, runs, and memory |
| PL-04 | Notifications: approval needed, run done, run failed | MVP | Channel is Telegram |
| PL-05 | Audit log: approvals and external actions | MVP | Read-only list in the UI |
| PL-06 | Settings: provider and model per agent | Next | Spend caps are set in the provider console |

## Agents

| ID | Feature | Status | Notes |
|---|---|---|---|
| AG-01 | Predefined agents, seeded into each workspace | MVP | List below |
| AG-02 | Create a custom agent: name, purpose, prompt, provider, model, tools, memory scope | MVP | |
| AG-08 | Create with AI: describe an agent and review the settings AI fills in | Next | Built. Picks only tools and output types the worker has; its cost counts in the sidebar's spend |
| AG-03 | Edit or disable an agent | MVP | Changes apply to new runs only; past runs keep their snapshot |
| AG-04 | Test an agent on sample input before using it in a pipeline | Next | |
| AG-05 | Tool access is a server-side allowlist, never set by prompt text | MVP | Security rule |
| AG-06 | Model providers: Anthropic Claude, OpenAI, Google Gemini, and OpenAI-compatible endpoints | MVP | Switching model means changing the agent's provider and model |
| AG-07 | Per-agent model settings: temperature, max output tokens, structured output schema, provider options, execution permissions | MVP | Provider options are validated per provider |

**Predefined agents**

| Workspace | Agent | Status |
|---|---|---|
| YouTube | Idea Researcher | MVP |
| YouTube | Competitor Analyst | MVP |
| YouTube | Scriptwriter | MVP |
| YouTube | Shot-List Writer | Next |
| YouTube | Rough-Cut Planner | MVP |
| Instagram | Repurposer | Next (built) |
| Instagram | Crop Planner | Later |
| Products | Market Researcher | MVP |
| Products | Stack Advisor | MVP |
| Products | Product Manager | MVP |
| Products | Story Writer | MVP |
| Products | Ticket Planner | MVP |
| Products | Coding Agent | Later |
| Products | QA Agent | Later |

## Pipelines and runs

| ID | Feature | Status | Notes |
|---|---|---|---|
| RN-01 | Start a predefined pipeline from a form with inputs | MVP | |
| RN-02 | Live status: queued, running, waiting for approval, done, failed, cancelled | MVP | |
| RN-03 | Step view: input, output, attempts, timing | MVP | |
| RN-04 | Retry a failed step, or cancel a run | MVP | Retry keeps earlier outputs |
| RN-05 | Resume automatically after an approval | MVP | |
| RN-06 | Run history per workspace | MVP | |
| RN-07 | Scheduled runs, for example a weekly idea batch | Later | Triggered through n8n |
| RN-08 | Versioned pipeline definitions; running runs keep their version | Next | Built for pipelines created in the app |
| RN-09 | Create and edit pipelines in the app: drag agents into order, choose approval points and the start form | Next | Built. Steps run in order; no branches |

## Approvals

| ID | Feature | Status | Notes |
|---|---|---|---|
| AP-01 | Approval inbox across all workspaces | MVP | |
| AP-02 | Approve or reject, with a note | MVP | |
| AP-03 | Edit the output before approving (scripts, ticket plans) | Next | |
| AP-04 | Every decision writes an audit event | MVP | |
| AP-05 | Rejection notes feed the workspace's feedback memory | Next | |

## Memory

| ID | Feature | Status | Notes |
|---|---|---|---|
| ME-01 | Brand profile per workspace: voice, audience, do and don't, example scripts | MVP | |
| ME-02 | Research sources saved with URL and retrieval date; outputs cite them | MVP | |
| ME-03 | View, edit, and delete any memory item | MVP | |
| ME-04 | Memory stays inside its workspace; no cross-workspace reads | MVP | |
| ME-05 | Feedback memory from rejections and edits | Next | |
| ME-06 | Semantic search over approved artifacts (pgvector) | Next | |

Memory is written only from approved artifacts, explicit edits in the Memory screen, or rejection notes. Raw agent output is never written to memory.

## YouTube workspace

| ID | Feature | Status | Notes |
|---|---|---|---|
| YT-01 | Idea generation from a topic and the brand profile; each idea has a rationale | MVP | |
| YT-02 | Competitor scan over channels or videos you list: titles, topics, publish dates, sources | MVP | YouTube Data API. No claim of full coverage |
| YT-13 | Inspiration page: save channels and liked videos with notes, see which ones boomed, and turn up to 5 picked videos into original ideas and a script | MVP | Pipeline `youtube.competitor_ideas`. Needs `YOUTUBE_API_KEY`. Boom scores also need `YOUTUBE_SCORES=on` |
| YT-03 | Script draft: outline and full script, citing research | MVP | |
| YT-04 | Shot list from the approved script | Next | |
| YT-05 | Footage intake from a Drive link or NAS path, with validation and malware scan | MVP | |
| YT-06 | Transcript and rough-cut plan with timecodes, for approval | MVP | |
| YT-07 | Brand-template render (intro, outro, captions, loudness), with QC | MVP | |
| YT-08 | Deliver the render to Drive and notify | MVP | |
| YT-09 | Publish checklist for manual upload: title, description, thumbnail brief | Next | Publishing stays manual |
| YT-10 | Editing workspace: video preview, storyboard scene cards, and transcript with timestamp navigation | MVP | Milestone A. No timeline. See [VIDEO-EDITING-EXPERIENCE.md](VIDEO-EDITING-EXPERIENCE.md) |
| YT-11 | Conversational editing: natural-language requests become structured edit-plan operations, confirmed before they run | MVP | Milestone B. The agent never edits media |
| YT-12 | Transcript-linked edits: shorten, remove, zoom, emphasise, highlight, insert B-roll or a graphic | MVP | Milestone B. Each line maps to source footage |
| YT-13 | Edit versions: history, comparison (a list of operation differences), and restore, with nothing discarded | MVP | Milestone C |
| YT-14 | Preview renders per version, with scene review status | MVP | Milestone C. Rendering runs in the Video Worker |
| YT-15 | Render job tracking, cancel, retry, and final render approval, with NAS and Drive delivery | MVP | Milestone D |

## Instagram workspace

| ID | Feature | Status | Notes |
|---|---|---|---|
| IG-01 | Captions, hook options, and CTAs from an approved script | Next | Built: pipeline `instagram.script_to_drafts`. You approve the drafts, or reject them with a note |
| IG-02 | Save drafts, with a manual publish checklist | Next | Built: saved as artifact kind `instagram_drafts`. Publishing stays manual |
| IG-03 | Crop and aspect-ratio variants from renders | Later | |

## Products workspace

| ID | Feature | Status | Notes |
|---|---|---|---|
| PD-01 | Idea intake: problem, target users, constraints | MVP | |
| PD-02 | Competitor research with sources | MVP | Needs a web search tool (open decision) |
| PD-03 | Stack recommendation with trade-offs, for approval | MVP | |
| PD-04 | PRD draft: problem, users, goals, requirements, non-goals, risks | MVP | |
| PD-05 | User stories with acceptance criteria, per epic | MVP | |
| PD-06 | Ticket plan: epics, tickets, dependencies, estimates; previewed before creation | MVP | |
| PD-07 | Create ClickUp tasks from the approved plan; retries never create duplicates | MVP | ClickUp workspace and list are available |
| PD-08 | Coding agent builds one ticket on a branch; you review and merge | Later | |
| PD-09 | QA agent writes a test plan per ticket | Later | |
| PD-10 | Deployment | Out of scope | Manual only |

## Integrations

| ID | Feature | Status | Notes |
|---|---|---|---|
| IN-01 | Google Drive: read a folder you choose, upload outputs | MVP | Drive account decided: same Google account as the Cloud project |
| IN-02 | ClickUp: create tasks in one list | MVP | |
| IN-03 | Notification channel: Telegram (email stays an alternative) | MVP | Decided 2026-11-28 |
| IN-04 | n8n: triggers and notification plumbing | MVP | Not the source of workflow truth |

## Interfaces

**UI screens (Next.js)**
- Dashboard: workspace switcher, active runs, waiting approvals, recent artifacts
- Agents: list, detail, create and edit
- Pipelines: list and start-run form
- Run detail: step timeline, inputs and outputs, retry and cancel
- Approvals inbox
- Artifacts library: ideas, research, scripts, briefs, PRDs, ticket plans
- Memory: brand profile, sources, feedback; view, edit, delete
- Audit log (Next)
- Settings: providers and notification channel (Next)

**API resources (NestJS)**
- `/workspaces`, `/agents`, `/pipelines`
- `/runs`, with `/runs/:id/steps`, `/runs/:id/retry`, `/runs/:id/cancel`
- `/approvals`, with `/approvals/:id/decision`
- `/artifacts`, `/memories`, `/audit-events`
- `/integrations` (Later)

These map to the tables created by the migrations in `db/migrations/`.

## Observability

| ID | Feature | Status | Notes |
|---|---|---|---|
| OB-01 | Execution history per run: workflow and agent executions, with status and timestamps | MVP | |
| OB-02 | Tool call history, with redacted inputs and output summaries | MVP | |
| OB-03 | Model calls: provider, model, tokens, estimated cost, latency | MVP | Costs come from our own price table |
| OB-04 | Errors and retry counts per step | MVP | |
| OB-05 | Approval events in the run timeline | MVP | |
| OB-06 | Live run updates through server-sent events | MVP | Polling is the fallback |
| OB-07 | OpenTelemetry-compatible spans, exported only when a collector is configured | Next | Off by default |
| OB-08 | No LangSmith. The worker refuses to start if LangSmith tracing is configured | MVP | Cost and privacy rule. See ADR 0001 |

## Skill engine (v2)

Deferred to v2. The full requirements and the build plan are in [v2/skill-engine.md](v2/skill-engine.md).

| ID | Feature | Status | Notes |
|---|---|---|---|
| SK-01 | Install skills from a GitHub repository, choosing which ones | v2 | Scripts are never run during install |
| SK-02 | Upload a ZIP containing a skill folder | v2 | |
| SK-03 | Create a custom skill in the dashboard | v2 | |
| SK-04 | Update and roll back a skill from its source | v2 | |
| SK-05 | Skill library: list, filters, details, file browser, enable or disable | v2 | |
| SK-06 | Assign skills to agents explicitly | v2 | Agents see only their assigned skills |
| SK-07 | Agents load skill instructions and references at runtime | v2 | Progressive loading |
| SK-08 | Run skill scripts in isolated containers, with approval | v2 | Needs the sandbox host |
| SK-09 | Declared configuration, secret references, and missing-dependency checks | v2 | |
| SK-10 | Execution logs for every script run | v2 | |

## Non-functional requirements

| ID | Requirement | Status |
|---|---|---|
| NF-01 | No public ports; access is through Tailscale only | MVP |
| NF-02 | Secrets come from `.env` (readable only by owner) until Docker secrets are in place | MVP |
| NF-03 | Spend limit per run; a run stops and is marked failed when it exceeds its budget | MVP |
| NF-04 | Untrusted content (URLs, documents, transcripts) cannot grant tools or change approvals | MVP |
| NF-05 | Database backups, with a restore test before relying on them | MVP |
| NF-06 | Pinned image versions; updates in a maintenance window | MVP |
