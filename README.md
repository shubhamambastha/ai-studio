# AI Studio

A personal AI studio for planning and producing content and software. It runs on your home server and you use it from anywhere over Tailscale.

It has three workspaces that share one agent engine:

- **YouTube:** video ideas, competitor scan, and scripts. Also: footage to rough cut, brand render, and delivery to Drive.
- **Instagram:** approved content repurposed into captions, hooks, and drafts. You publish manually.
- **Products:** research, stack recommendation, PRD, user stories, and ClickUp tickets. Later: coding agents that build tickets on branches.

Nothing is published, created in ClickUp, or deleted without your approval.

![Roadmap and scope](docs/images/roadmap.png)

![Architecture diagram](docs/images/ai-studio-architecture.png)

## Status

Foundation only. The Postgres service, the database schema, and the environment template exist. The app (Next.js UI, NestJS API, LangGraph worker) has not been built yet. The MVP scope is decided: YouTube and product pipelines, footage to edit package, n8n notifications and ClickUp, memory, and NAS-backed backups. See [Open decisions](#open-decisions) for what is still needed.

## Documentation

| Document | What it covers |
|---|---|
| [ai-studio-plan.md](ai-studio-plan.md) | Architecture, stack decisions, and the weekend plan |
| [docs/FEATURES.md](docs/FEATURES.md) | What the system does, by feature ID and status |
| [docs/FLOWS.md](docs/FLOWS.md) | How work moves through the system, with approval points |
| [docs/README.md](docs/README.md) | Index of every document: architecture, data, API, agents, pipelines, operations, security, testing |
| [docs/build/](docs/build/) | Build guide: one document per part, with numbered steps and done-when checks |
| [diagrams/](diagrams/) | Architecture and footage-to-edit workflow (open in a browser) |
| [specs/](specs/) | JSON sources for the diagrams |
| [evidence/](evidence/) | Visual checks for the diagrams |

Build from [FEATURES.md](docs/FEATURES.md) and [FLOWS.md](docs/FLOWS.md). The plan explains why the stack is what it is.

## Architecture

| Component | Responsibility |
|---|---|
| Next.js UI | Workspaces, agents, runs, approvals, artifacts, memory. Calls the API only. |
| NestJS API | Authentication, CRUD, approvals, audit log. The only component that writes product records. |
| LangGraph worker | Runs pipelines as graphs. Checkpoints in Postgres. Calls agent steps and tools. |
| PostgreSQL + pgvector | Source of truth for runs, approvals, artifacts, and memory. Vector search comes later. |
| LLM layer | Provider settings, and LangChain.js chat models for Anthropic, OpenAI, Gemini, and OpenAI-compatible endpoints. |
| n8n | Connectors and notifications. Not the source of workflow truth. |
| Video worker | FFmpeg with fixed templates. Remotion or HyperFrames for approved templates only. |
| NAS | Footage and renders. |
| DaVinci Resolve | Manual finishing only. |

Everything except the UI runs on an Ubuntu VM with Docker Compose, on a Proxmox host. Access goes through Tailscale. No service publishes a port to the public internet.

## Stack

| Layer | Choice | Status |
|---|---|---|
| UI | Next.js with TypeScript | Planned |
| API | NestJS with TypeScript | Planned |
| Orchestration | LangGraph.js with a Postgres checkpointer | Planned |
| Model utilities | LangChain.js: chat models, tools, structured output, loaders, retrieval | Planned |
| Database | PostgreSQL 16 with pgvector (`pgvector/pgvector:pg16`) | Ready |
| Integrations | n8n | Planned |
| Media | FFmpeg; HyperFrames and Remotion, both allowed | Planned |
| Finishing | DaVinci Resolve, manual | Later |
| Models | Anthropic Claude, OpenAI, Google Gemini, and OpenAI-compatible endpoints, through LangChain.js chat models behind a provider layer | Planned |
| Observability | Application-owned, in PostgreSQL. LangSmith is not used | Planned |
| Access | Tailscale | Ready |

Hermes is not part of the platform. Your existing install is left as it is.

## Repository layout

```
ai-studio/
├── README.md                 this file
├── ai-studio-plan.md         architecture, decisions, weekend plan
├── docs/
│   ├── FEATURES.md           features by ID and status
│   └── FLOWS.md              flows, gates, and LangGraph mapping
├── docker-compose.yml        Postgres service (app services are added with the app)
├── .env.example              environment template
├── db/
│   ├── init/                 extensions, run once on an empty volume
│   ├── migrations/           numbered SQL migrations, applied in order
│   ├── grants.sql            roles and privileges, applied after migrations
│   └── migrate.mjs           migration runner
├── diagrams/                 HTML diagrams
├── specs/                    JSON specs for the diagrams
└── evidence/                 visual checks for the diagrams
```

The app code will sit beside these as `web/` (Next.js), `api/` (NestJS), and `worker/` (LangGraph). None exist yet.

## Getting started

**Prerequisites**
- An Ubuntu VM with Docker and Docker Compose v2.
- Tailscale on the VM and on the devices you will use.
- An Anthropic API key, with a monthly spend cap set in the Anthropic console.

**Start the database**

```bash
cp .env.example .env          # then fill in the passwords and API keys
chmod 600 .env
docker compose up -d db
docker compose --profile tools run --rm migrate   # apply migrations and create app roles
```

The database publishes no ports. Only containers on the internal network can reach it.

**Start the app**

```bash
(cd api && npm ci && npm run set-password)   # creates the owner password and secrets
docker compose up -d --build
```

Open http://localhost:3000 and sign in. To work on the screens with live reload, run `docker compose stop web`, then `npm --prefix web run dev`.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `POSTGRES_PASSWORD` | Yes | Database password |
| `ANTHROPIC_API_KEY` | Yes, for Anthropic agents | Claude API key |
| `OPENAI_API_KEY` | For OpenAI agents | OpenAI API key |
| `GOOGLE_API_KEY` | For Gemini agents | Gemini API key |
| `GOOGLE_DRIVE_FOLDER_ID` | MVP | Folder for footage and deliveries |
| `CLICKUP_LIST_ID` | MVP | List that receives product tickets |
| `NOTIFY_TELEGRAM_CHAT_ID` | MVP | Telegram chat for notifications, if Telegram is chosen |

Model calls go through OpenRouter: see [docs/openrouter.md](docs/openrouter.md) for the setup. Pick the model all agents use, and see today's and this month's spend, at the bottom left of the sidebar.

Keep `.env` out of git. It is already listed in `.gitignore`.

## Security

- No public ports. Access is through Tailscale only.
- The database publishes no ports.
- Secrets live in `.env`, readable only by you, for now. Move them to Docker secrets before anything leaves the VM.
- Each agent can use only the tools on the server-side allowlist. Prompt text cannot grant tools.
- Text from URLs, documents, and transcripts is untrusted. It cannot grant tools or change approvals.
- Every approval and external action is written to the audit log.
- Each run has a spend limit.
- LangSmith is not used. The worker refuses to start if LangSmith tracing is configured.

## Operations

- Image versions are pinned. Update them in a maintenance window, after a backup.
- Backups: the database and media need backups, and a restore test, before you rely on them. Not set up yet.
- Logs: `docker compose logs <service>`.

## Diagrams

The diagrams were built with the archify skill. To regenerate one, from the archify skill folder:

```bash
node bin/archify.mjs validate architecture "<path to specs/ai-studio-architecture.json>" --quality showcase --json
node bin/archify.mjs deliver architecture "<path to specs/ai-studio-architecture.json>" "<output.html>" --quality showcase --json
```

Use `workflow` in place of `architecture` for the workflow spec.

## Roadmap

1. **Now:** foundation, which is the database, schema, and configuration.
2. **MVP:** the app scaffold. YouTube ideas and scripts. Product planning through ClickUp ticket creation. Footage intake, rough cut, brand render, Drive delivery, and the AI-first editing workspace (storyboard, transcript, assistant, versions). Approvals, notifications, memory, the audit log, and backups to the NAS. MFA on the owner login where available.
3. **Next:** shot list, Instagram drafts, feedback memory, agent tests.
4. **Later:** coding agents, QA agents, crop variants.
5. **V2:** the agent skill engine: install skills from GitHub or ZIP, assign them to agents, run their scripts in a sandbox. See [docs/v2/skill-engine.md](docs/v2/skill-engine.md).

Feature-level detail is in [docs/FEATURES.md](docs/FEATURES.md).

## Open decisions

- None right now. Decided on 2026-11-28: Telegram for notifications, provider web search first, one Google account for Drive and the YouTube key, a ClickUp list, and a server with 6 to 8 cores, 16 GB RAM or less, and no GPU yet (planned).

The decision record is in [ai-studio-plan.md](ai-studio-plan.md) under "Decision 2026-11-28".
