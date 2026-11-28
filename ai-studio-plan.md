# AI Studio: Proxmox Architecture and Weekend MVP

![Roadmap and scope](docs/images/roadmap.png)

![Architecture diagram](docs/images/ai-studio-architecture.png)

![Deployment and trust boundaries](docs/images/deployment.png)

## Decision 2026-11-28: keep the original stack

The locked decisions below stand. The alternative proposed on this date was not adopted.

- **Stack:** as locked below. Next.js + TypeScript UI, NestJS API, PostgreSQL with pgvector, LangGraph.js for workflows, n8n for integrations and notifications.
- **Model access:** every LLM call goes through a provider layer built on LangChain.js chat models: Anthropic Claude, OpenAI, Google Gemini, and OpenAI-compatible endpoints. LangSmith is not used. See [docs/adr/0001-langchain-with-langgraph.md](docs/adr/0001-langchain-with-langgraph.md). Each agent row stores `provider` and `model`, so switching models is a data change. The Claude Agent SDK is not the agent engine for the MVP.
- **Hermes:** removed from the platform. Your existing install on the server stays untouched. Memory is built on Postgres and pgvector instead.
- **Video:** in the MVP (decided 2026-11-28). A transcript-based rough-cut plan with human approval, brand-template render, QC, NAS storage, Drive upload, and notification. Publishing stays manual.
- **MVP scope:** YouTube ideas and scripts, footage to edit package with an AI-first editing workspace (see docs/VIDEO-EDITING-EXPERIENCE.md), and product planning through ClickUp tickets, all behind approval. n8n notifications, memory, MFA where available, and NAS-backed backups are included. The weekend plan below covers the first working slice only; the rest follows the build guide order. Coding agents come later, one ticket at a time, with a human merge.

**Open decisions:** server specs (CPU, RAM, GPU), the Google account that holds Drive footage, the ClickUp workspace, the notification channel, and confirmation of the weekend scope. Claude API key and budget: confirmed.

Updated 2026-11-28. The workspace contained no existing application or server deployment files, so this plan does not assume a particular Proxmox layout.

## Locked decisions

- One desktop-first web app with Content Studio (YouTube/Instagram) and Product Studio workspaces.
- Next.js + TypeScript UI; NestJS API; PostgreSQL with pgvector; LangGraph.js for durable, approval-aware workflows; n8n for event delivery and third-party integrations.
- Cloud LLM API adapters behind the backend. Hermes is not part of the platform. Your existing install is left alone.
- A separate video worker uses FFmpeg for media inspection, proxy/transcode, audio and deterministic filters; Remotion or HyperFrames for template-led graphics; DaVinci Resolve for human finishing.
- Proxmox hosts a dedicated Ubuntu Server VM running Docker Compose. Keep bulk media on NAS/TrueNAS and use Google Drive as an optional ingest/delivery connector.
- Tailscale is the private access path. No app, database, Redis, n8n editor ports are published directly to the public internet.

## Service topology

```mermaid
flowchart LR
  Browser[Desktop browser via Tailscale] --> Proxy[HTTPS reverse proxy]
  Proxy --> UI[Next.js]
  UI --> API[NestJS API]
  API --> PG[(Postgres + pgvector)]
  API --> Graph[LangGraph worker]
  Graph --> LLM[Cloud LLM APIs]
  Graph --> N8N[n8n webhooks / integrations]
  Graph --> Video[Video worker]
  Video --> NAS[(NAS media share)]
  Video --> Drive[Google Drive API]
  Video --> Resolve[Resolve workstation: manual handoff]
  N8N --> API
```

Suggested VM starting point: 4–8 vCPU, 16 GB RAM, 100 GB SSD for OS/database/app state; keep source footage and renders on NAS. Increase based on actual concurrency. Video rendering is CPU/disk intensive; place that worker on a separate VM or workstation if it competes with the database. These are planning estimates, not measured sizing guarantees.

## Responsibilities and integration choices

| Component | Owns | Integration boundary |
|---|---|---|
| Next.js | Workspace UI, run status, approval screens, asset browser | Calls NestJS only |
| NestJS | Auth/session, CRUD, authorization, API validation, audit log | Private internal network; never forwards arbitrary shell commands |
| LangGraph.js | Business workflow state, retries, checkpoints, pause/resume | Postgres checkpointer; nodes call narrow internal services |
| PostgreSQL + pgvector | Projects, content, run metadata, approvals, search embeddings | Private network, backups tested before production |
| n8n | OAuth connectors, notifications, scheduled triggers, simple event plumbing | Webhooks authenticated and allowlisted; not the source of workflow truth |
| Video worker | Sandboxed media jobs and generated assets | Job queue/API with per-job workspace and resource limits |
| FFmpeg | Proxies, normalize, trim, resize, subtitles/burn-in, mux/transcode | Fixed argument templates; never accept arbitrary user-supplied filter/command strings |
| Remotion / HyperFrames | Brand templates, titles, lower thirds, explainers and graphics | Render only approved project templates/parameters |
| Resolve | Human creative polish and timeline decisions | Export XML/DRP or media package for local import; scripting optional and version-tested |

**Choice note:** HyperFrames is a separate HTML-to-video authoring/render workflow; use it for motion graphics and compositions, and keep Remotion for templates that need React. Both are allowed (decided 2026-11-28, replacing the earlier plan to pick one per template family). Keep one shared template format and job interface so the two engines stay interchangeable, and check each one's licence before relying on it. Resolve scripting exists in official documentation, including external scripting controls in the Studio edition; availability and behavior depend on installed edition/version and local environment. Plan a human import/finish/export handoff first, not unattended Resolve control.

## Trust boundaries and security

1. Put the Ubuntu VM and NAS on a restricted VLAN; permit only required NAS paths and Tailscale ingress.
2. Expose HTTPS through a reverse proxy reachable over Tailscale. Require identity-aware authentication; use a single-owner account initially and MFA where available.
3. Keep Postgres, Redis, n8n, API, and worker endpoints on private Docker/VM networks. Bind no database or admin ports to the LAN/public interface.
4. Store secrets in Docker secrets or a root-readable secrets directory outside Git. Encrypt backups. Use separate credentials for LLM providers, Drive, n8n, and database roles.
5. Treat imported transcripts, URLs, documents, and media metadata as untrusted input. Agents cannot turn text from assets into tool permissions. Use explicit allowlists for outbound hosts and integrations.
6. Restrict video workers to a job-specific mount, no Docker socket, no host root, CPU/memory/time quotas, and an egress allowlist. Delete temporary job data by retention policy.
7. Require a human approval step before public posting, sending a product ticket to an external tracker, deleting source files, or making irreversible edits. Save an audit event for approvals and external actions.
8. Pin tested container versions, update on a maintenance window, monitor service health and disk space, and test database plus media backup restoration.

## Initial data model

- `users`, `sessions`, `roles`: single-user now, extensible ownership model; store only necessary identity data.
- `workspaces`: `content` or `product`, title, settings JSON, brand/profile reference.
- `projects`: workspace, name, status, owner, metadata.
- `agents`: name, purpose, system prompt/version, allowed tools, model route, enabled flag. Tool permissions are server-side policy, not prompt text.
- `workflow_definitions`: versioned graph name/configuration; `workflow_runs`: status, thread ID, inputs, timestamps, error summary, result references.
- `approvals`: run/node, requested action, sanitized preview, decision, actor, timestamp.
- `artifacts`: project/run, kind (research, brief, script, PRD, ticket batch, media), URI, checksum, metadata, provenance.
- `assets`: storage URI, MIME/size/hash, source, consent/rights note, retention state; keep binary media out of Postgres.
- `integrations`: provider, encrypted credential reference, scopes, health state; never store raw OAuth tokens in ordinary JSON columns.
- `audit_events`: actor, action, target, timestamp, outcome, correlation ID. Avoid logging prompt secrets or full raw media.
- `memories` (MVP): scoped fact/text, source artifact, confidence, expiry, optional embedding. Do not mix one project's confidential context into another.

Use relational rows as the source of truth; vector search is an index over approved artifacts, not an authority. LangGraph checkpoints are operational workflow state and should not replace product records or audit events.

## Workflow design

Each graph node has typed input/output, bounded retries, idempotency key, timeout, and structured logs. Persist checkpoint state after each meaningful node. Store large documents/media externally and put artifact IDs in graph state.

**YouTube research-to-script:** idea intake → collect sources/competitor examples with URLs and timestamps → summarize evidence with citations → propose angles → draft outline/script → human review/edit → save approved brief/script. Competitor research must respect platform access and available APIs; do not promise full coverage of arbitrary channels.

**Footage-to-edit-package:** user supplies Drive item or NAS folder → validate ownership, file types, size and malware scan → copy to job workspace → probe media/create proxy → optional speech-to-text and shot/scene suggestions → create editable cut plan with source timecodes → human approves cut plan → deterministic FFmpeg assembly and/or branded template render → QC (duration, audio peak/loudness, black frames, output metadata) → preview → human approves → deliver to Drive/NAS → optional Resolve handoff. Automated scene selection and aesthetic judgment remain suggestions; the MVP should not claim an editor-quality autonomous cut.

**Product idea-to-PRD:** idea intake → market/competitor evidence → assumptions and risks → user/persona and requirements → architecture recommendation with tradeoffs → human approval → create issue batch in tracker through n8n/API after preview.

**Instagram repurposing:** approved source/script → propose short captions/hooks/crops → create aspect-ratio variants → human review → save drafts. Publishing stays manual until platform authorization, policies, and safety checks are proven.

## Weekend implementation plan

Assumes one developer and an available Proxmox host. Treat each day as a focused work block; cloud OAuth setup and NAS networking can add time.

**Friday evening — foundation (2–3 hours)**
- Create Ubuntu VM, update OS, configure Tailscale and firewall; reserve a NAS media share and app-data directory.
- Add Docker Compose services for Postgres/pgvector, Redis, and n8n. Set secrets out-of-repo and create a database backup job.
- Verify only intended private access paths.
**Saturday — thin vertical slice (6–8 hours)**
- Scaffold Next.js dashboard and NestJS API with login, workspace/project pages, run list, artifact view, and approval inbox.
- Add migrations for the initial tables and a minimal agent/workflow registry.
- Implement one LangGraph workflow: idea → structured research brief → human approval → saved artifact. Checkpoint in Postgres; use one cloud LLM provider adapter.
**Sunday — media pipeline and hardening (6–8 hours)**
- Add isolated worker and a job queue. Start with probe/proxy, a fixed FFmpeg trim/concat template, output metadata and preview. Store job files on NAS.
- Add one branded title/lower-third template via Remotion or HyperFrames after checking current licensing and rendering fit. Keep Resolve as a manual handoff.
- Add authenticated n8n notification/Drive integration only if OAuth is ready; otherwise save to NAS and test manual retrieval.
- Review access boundaries, backups, audit records, and failure/retry behavior. Record remaining operational tasks.

## Prioritized MVP

1. Dashboard with Content/Product workspaces, projects, workflow run history, artifact review, and approval inbox.
2. YouTube idea → cited research brief → script outline → user approval.
3. Upload/reference footage → proxy + deterministic trim/caption/title output → preview → approval → NAS delivery.
4. Product idea → PRD draft → approval → ClickUp tickets through n8n after preview (needs the ClickUp workspace).
5. Add Instagram repurposing, Drive automation, scheduled agents, vector retrieval, and Resolve scripting after the core run/review loop is reliable.

## Verified capabilities vs assumptions

- **Verified:** LangGraph persistence supports thread-scoped checkpoints, resume, human-in-the-loop and fault tolerance; Postgres checkpointer is documented. Use the current package docs when implementing because APIs evolve.
- **Verified:** Remotion can render locally/server-side; its licensing varies by user/team and automation usage. Individual/small teams up to three qualify for the stated free license in the current FAQ, but validate eligibility and terms before deployment. Larger organizations may need a paid automation license.
- **Verified:** FFmpeg exposes filter graphs for media processing; its codec and build licensing implications depend on the exact build/options.
- **Verified:** Blackmagic's current Resolve manual documents external scripting options as Studio-only. Exact scripting workflow and supported functions remain version/platform dependent.
- **Verified only at product level:** HyperFrames advertises AI-authored HTML-to-video preview/rendering and a CLI initializer. It is optional; test current CLI, render dependencies, stability and license before relying on it.
- **Planning assumptions:** Proxmox can host an Ubuntu VM with Docker and NAS connectivity; Tailscale is acceptable; and Google Drive OAuth can be authorized. These require local verification.
- **Not promised:** Fully autonomous creative editing, reliable automatic story selection, competitor data completeness, or unattended Resolve finishing/publishing.

## Official references

- [LangGraph.js persistence](https://langchain-ai.github.io/langgraphjs/how-tos/persistence-postgres/)
- [LangGraph.js human-in-the-loop](https://github.com/langchain-ai/langgraphjs/blob/main/docs/docs/concepts/human_in_the_loop.md)
- [n8n queue mode](https://docs.n8n.io/hosting/scaling/queue-mode/)
- [n8n security](https://n8n.io/legal/security/)
- [Remotion rendering](https://www.remotion.dev/docs/render)
- [Remotion licensing FAQ](https://www.remotion.dev/docs/license/faq)
- [HyperFrames](https://www.hyperframes.dev/create)
- [FFmpeg documentation](https://ffmpeg.org/documentation.html)
- [DaVinci Resolve Reference Manual](https://documents.blackmagicdesign.com/UserManuals/DaVinciResolveReferenceManual.pdf)
