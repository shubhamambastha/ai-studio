# AI Studio: Build Guide

**Status:** Final for parts 1 to 9. Part 1 passes on real PostgreSQL 16 and Redis 7.4 in Docker (still to run on the VM). Part 2 is in progress. Part 3 is in progress: the code and mocked tests are done, and the live-provider steps wait for API keys. Part 4 is in progress: the engine and both pipelines run end to end against the real API, Postgres and Redis with a scripted model, and both pipelines also ran with real Anthropic models. The four research tools are built (search and fetch checked live, YouTube waits for a key). Checkpoint pruning is open. Part 6 is in progress: both workflows and the idempotent API client are done and tested against mocks. n8n runs on your own server, so setting it up and the real-account steps wait for you, and step 4 waits for part 2's approvals. Part 7 is not started. Part 8 is built in `media-worker/src/drive/` and passes its tests against a fake Drive server. The Google Cloud setup, the live checks and the API routes are open. Part 9 is in progress: the render module in `media-worker/` runs eight job types on the `media` queue (FFmpeg, plus HyperFrames for title and lower-third overlays) and passes its tests against real FFmpeg and a real render, with a fake API. HyperFrames was chosen over Remotion (see part 9, step 10). The API's media routes and the Compose service are open.

This guide breaks the build into parts. Each part has its own document with numbered steps. Every step ends with a **Done when** check, so you know it's finished before moving on.

Features are referenced by ID from [../FEATURES.md](../FEATURES.md). Flows are in [../FLOWS.md](../FLOWS.md). The reference documents (architecture, data model, API, agents, pipelines, security, testing, operations) are indexed in [../README.md](../README.md).

## Parts and build order

| # | Part | Document | Service or module | Needed for |
|---|---|---|---|---|
| 1 | PostgreSQL and Redis | [01-postgresql.md](01-postgresql.md) | `db`, `redis` | Everything |
| 2 | API (NestJS) | [02-api-nestjs.md](02-api-nestjs.md) | `api` | UI, worker |
| 3 | LLM layer (LangChain.js chat models for Claude, OpenAI, Gemini, and OpenAI-compatible endpoints) | [03-llm-api-worker.md](03-llm-api-worker.md) | module in `worker` | Agent steps |
| 4 | LangGraph worker | [04-langgraph-worker.md](04-langgraph-worker.md) | `worker` | Pipelines and approvals |
| 5 | UI (Next.js) | [05-ui-nextjs.md](05-ui-nextjs.md) | `web` | Using the system |
| 6 | n8n: notifications and ClickUp | [06-n8n.md](06-n8n.md) | `n8n` | PL-04, IN-02, PD-07 |
| 7 | NAS media storage | [07-nas-media-storage.md](07-nas-media-storage.md) | `media-worker` storage module, host mounts | YT-05, footage |
| 8 | Google Drive | [08-google-drive.md](08-google-drive.md) | `media-worker` storage module | IN-01, YT-05, YT-08 |
| 9 | Video render worker | [09-video-worker.md](09-video-worker.md) | `media-worker` render module | YT-06, YT-07 |

**MVP:** parts 1 to 9, including the video editing milestones A to D. Parts 1 to 5 run the YouTube and product-planning pipelines end to end with approvals. Part 6 adds notifications and ClickUp. Parts 7 to 9 add NAS storage, Drive, and the footage-to-edit-package pipeline. Build in order, and treat parts 1 to 5 as the first working slice.
**V2:** the agent skill engine, with its own build plan in [../v2/skill-engine.md](../v2/skill-engine.md). It starts after the MVP.

```mermaid
flowchart LR
  P1["1 PostgreSQL + Redis"] --> P2["2 API"]
  P2 --> P3["3 LLM API worker"]
  P3 --> P4["4 LangGraph worker"]
  P4 --> P5["5 UI"]
  P2 --> P6["6 n8n"]
  P1 --> P7["7 NAS storage"]
  P7 --> P8["8 Google Drive"]
  P8 --> P9["9 Video render"]
  P4 --> P9
```

## Video editing milestones

These four milestones add the AI-first editing experience to the video part of the build. They extend part 9 and do not add a part. The design is in [../VIDEO-EDITING-EXPERIENCE.md](../VIDEO-EDITING-EXPERIENCE.md), and the decision is [../adr/0002-ai-first-video-editing.md](../adr/0002-ai-first-video-editing.md). Features: YT-10 to YT-15, all MVP.

![Milestones and their dependencies](../images/video-editing-milestones.png)

| Milestone | Scope | Needs first | Done when |
|---|---|---|---|
| **A: Editing workspace foundation** | Video project view. Preview player with seek and timestamp jumps. Storyboard scene cards. Transcript with timestamp navigation. Read-only view of the initial edit plan. | Part 5 (UI), part 9 (first render and proxy), the transcript and cut plan from the footage pipeline | You can open a project, see scene cards, click a transcript line, and the preview jumps there |
| **B: Conversational editing** | Assistant panel. Natural-language requests tied to a scene or transcript selection. The Editing Agent in the worker. Structured operations. Proposal view and confirmation flow. | Part 4 (worker), milestone A | A request becomes typed operations, shows the affected scenes, and nothing runs until you confirm |
| **C: Versioning and review** | Immutable versions and parent links. Version list, comparison, restore. Preview renders per version. Scene review status. Approval of a version. | Milestone B, part 9 (render queue) | Each confirmed change creates a version and a preview. You can compare two versions and restore an old one without losing any |
| **D: Production readiness** | Render job tracking, cancellation, retry, and error recovery. Final render approval. Delivery to the NAS and Google Drive. | Milestone C, parts 7 and 8 | A cancelled or failed render can be retried, the final render needs explicit approval, and the result is delivered and recorded |

**Order:** A, then B, then C, then D. Part 9's own steps (probe, proxy, fixed render, QC) come before A. Parts 7 and 8 already come before part 9, so D has them.

**Not in scope:** a multitrack timeline, drag-and-drop clip editing, manual keyframes, or manual trim handles. Resolve stays the manual finishing step.

**Open questions for these milestones:** none right now. All were decided on 2026-11-28 and are recorded in [../VIDEO-EDITING-EXPERIENCE.md](../VIDEO-EDITING-EXPERIENCE.md) and [../adr/0002-ai-first-video-editing.md](../adr/0002-ai-first-video-editing.md).

## Repository layout

```
ai-studio/
├── db/                 part 1: schema, migrations, init scripts
├── api/                part 2: NestJS API
├── worker/             parts 3 and 4: LLM adapters, LangGraph pipelines, job consumer
├── web/                part 5: Next.js UI
├── n8n/workflows/      part 6: exported n8n workflows (no credentials)
└── media-worker/       parts 7 to 9
    ├── src/            part 9: FFmpeg jobs and the queue consumer. Part 7 and 8's storage code goes here too
    ├── templates/      brand templates as JSON
    ├── test/           fixtures made with FFmpeg, and the tests
    └── Dockerfile      pinned FFmpeg image
```

## Ground rules

- **One writer for product data.** Only the API writes product records. Workers write through the API's internal endpoints. The exception is the LangGraph checkpointer, which writes its own `langgraph` schema.
- **Secrets stay in `.env`** (readable only by you) or in an encrypted credential file. Never in code, in workflow exports, or in logs.
- **Finish parts in order.** A part is done when all its steps pass their checks.
- **Use git from the start.** Run `git init` in the project folder before part 1, and commit after each step. The folder isn't a git repository yet.
- **Pin versions** of every image and package you add. Update them in a maintenance window, after a backup.
- **Small steps.** If a step takes more than a few hours, split it.

## Decisions to settle before the part that needs them

| Decision | Recommendation | Needed by |
|---|---|---|
| Job queue | BullMQ on Redis, as in the original plan | Part 2 |
| Schema changes | Numbered SQL migrations with a small runner (`db/migrate.mjs`). Done | Part 1 |
| Login | Single owner: password hash and session cookie. MFA where available (a second factor on the owner login) | Part 2 |
| Worker-to-API auth | Shared service token, reachable only on the internal network | Part 2 |
| LangGraph checkpoints | Postgres checkpointer in a `langgraph` schema | Part 4 |
| Notification channel | Telegram or email | Part 6 |
| ClickUp list | One list for product tickets | Part 6 |
| NAS protocol | NFS for TrueNAS, SMB for ZimaOS | Part 7 |
| Drive scopes | `drive.readonly` plus `drive.file` | Part 8 |
| Remotion and HyperFrames | Both allowed. Decided 2026-11-29: HyperFrames renders every template for now (Apache-2.0, variables map onto the template). Remotion is not used. Reasons and measurements are in part 9, step 10 | Part 9 |
| Default model | Anthropic, with OpenAI and Gemini available per agent | Part 3 |
| LangChain.js and LangGraph.js versions | Verified on 2026-11-28 (see part 3). Pin exact versions in the lockfile. Done | Part 3 |

## Open items from the plan

- Server specs: decided. 6 to 8 cores, 16 GB RAM or less, no GPU yet (planned). Render on CPU, one job at a time, and keep GPU encoding as an upgrade.
- Google account: decided. One account holds the Cloud project, the YouTube key, and the Drive footage and delivery folders.
- ClickUp workspace and list: available. Put the list ID in `.env` as `CLICKUP_LIST_ID`.
- YouTube Data API key: available. Put it in `.env` as `YOUTUBE_API_KEY`. Never commit it.
- Web search: decided. Start with the provider's built-in search, then separate search APIs within their free limits.
