# Architecture

**Status:** Draft. It describes the target system. The decisions behind it are in [ai-studio-plan.md](../ai-studio-plan.md) and [ADR 0001](adr/0001-langchain-with-langgraph.md).

**To reach Final:** Parts 1 to 9 are built and the running system matches this document, including the video editing path. Update the diagram and components table where they differ.

![Deployment and trust boundaries](images/deployment.png)

![Architecture diagram](images/ai-studio-architecture.png)

## Summary

AI Studio is a self-hosted system on a Proxmox host. A single owner uses it from a browser or phone over Tailscale. A web dashboard talks to an API. The API is the only writer of product data. A worker runs agents and pipelines as LangGraph graphs. A media worker handles files, FFmpeg, and render jobs. n8n handles notifications and a few third-party actions. Model calls go to external providers.

## Components

| Service | Technology | Owns | Talks to |
|---|---|---|---|
| `proxy` | Reverse proxy with a Tailscale certificate | HTTPS entry point | `web`, `api` |
| `web` | Next.js, TypeScript | Screens only. No data of its own | `api` |
| `api` | NestJS, TypeScript | Product data, auth, approvals, audit, internal endpoints | `db`, `redis` |
| `worker` | LangGraph.js, LangChain.js | Agent and pipeline execution, checkpoints, the LLM layer | `api` (internal), `db` (`langgraph` schema), `redis`, model providers, `media-worker` (through the queue) |
| `media-worker` | Node, FFmpeg, ClamAV | File intake, checksums, scans, retention, renders | `redis`, `api` (internal), NAS mount, Google Drive |
| `n8n` (your own server, outside Compose) | n8n | Notifications and ClickUp actions | `api` (webhooks), Telegram or email, ClickUp |
| `db` | PostgreSQL 16 with pgvector | All product data and retrieval | Internal network only |
| `redis` | Redis 7.4 | Job queues, live-event channel | Internal network only |
| `migrate` | Node, one-off job | Applies migrations and grants | `db` |

Outside the VM: the NAS (footage and renders), Google Drive, ClickUp, Telegram or email, the model providers, and the YouTube Data API.

## Diagram

```mermaid
flowchart LR
  Owner["Owner: browser or phone"] -->|Tailscale| Proxy["proxy"]
  Proxy --> Web["web (Next.js)"]
  Proxy --> API["api (NestJS)"]
  API --> DB[("PostgreSQL + pgvector")]
  API <--> Redis[("Redis")]
  Worker["worker (LangGraph)"] <--> Redis
  Worker -->|"internal endpoints"| API
  Worker --> DB
  Worker --> Models["Model providers: Claude, OpenAI, Gemini"]
  Worker -->|"media jobs"| Redis
  MediaW["media-worker"] <--> Redis
  MediaW --> NAS[("NAS: footage, renders")]
  MediaW --> Drive["Google Drive"]
  MediaW -->|"internal endpoints"| API
  API -->|"webhooks"| N8N["n8n"]
  Worker -->|"notify"| N8N
  N8N --> Notify["Telegram or email"]
  N8N --> ClickUp["ClickUp"]
  Owner -.->|"manual"| Resolve["DaVinci Resolve"]
```

## Data flow for a run

1. The owner starts a pipeline in the Pipelines screen. The web app calls `POST /runs`.
2. The API creates the run as `queued`, writes it to the database, and enqueues a `start` job on the `runs` queue.
3. The worker takes the job, builds the graph for the pipeline, and starts the thread (thread ID equals run ID).
4. Each agent step loads its configuration through the API, calls its model through the LLM layer, runs its tools, and saves its output as an artifact. Every model and tool call is recorded.
5. At a gate, the worker asks the API to open an approval, and the run pauses. Nothing is held in memory while it waits.
6. The owner decides in the Approvals screen. The API records the decision, writes an audit event, and enqueues a `resume` job.
7. The worker resumes the thread. Approve moves on. Reject reworks the step with the note, up to two times.
8. External actions run only after their preview is approved, if the policy requires approval. They use idempotency keys.
9. Events go from the worker to the API over `/internal/events`, which publishes them on Redis. The browser receives them through server-sent events.

## Single-writer rule

Only the API writes product records. Workers call its internal endpoints. The one exception is LangGraph's checkpointer, which writes only the `langgraph` schema. The media worker writes file records through the API as well.

## Queues and channels

| Name | Type | Producers | Consumers | Purpose |
|---|---|---|---|---|
| `runs` | BullMQ queue | `api` | `worker` | Jobs: `start`, `resume`, `retry-step`, `cancel` |
| `media` | BullMQ queue | `worker`, `api` | `media-worker` | File intake, scans, renders, deliveries |
| `external` | BullMQ queue | `api`, `worker` | `api` (calls n8n and Drive) | External actions after approval |
| `events` | Redis pub/sub | `api` (internal endpoint) | `api` (SSE to the browser) | Live run updates |

## Trust boundaries

1. **Public internet.** Nothing is published. The proxy is reachable only through Tailscale.
2. **Tailscale.** The owner's devices. Access requires the owner's Tailscale identity.
3. **Internal Docker network.** Every service except `proxy` lives here. The database and Redis publish no ports.
4. **Media storage.** The NAS is reached only from `media-worker`, through mounts with the right read and write rules. Footage is read-only to workers.
5. **External services.** Model providers, Drive, ClickUp, Telegram, and the YouTube API. Outbound only, with keys held in backend secret storage.
6. **Content from outside.** Web pages, YouTube metadata, transcripts, and documents are untrusted. They are data for agents, never instructions that grant tools. See [security.md](security.md).

## Deployment

The VM runs Docker Compose with these services: `proxy`, `web`, `api`, `worker`, `media-worker`, `db`, `redis`, and `migrate` (a one-off job). Only `proxy` has a published port, and it's bound to the Tailscale address. Named volumes hold the database and Redis data. n8n runs on a separate server that you already operate. The NAS is mounted on the host and passed to `media-worker` read-only or read-write by folder. Images are pinned.

## Failure behaviour

| Failure | What happens |
|---|---|
| Worker crashes mid-step | On restart, `running` runs resume from the last checkpoint. Finished steps don't run again |
| Model provider errors | Retried up to three times for transient errors, then the step fails and the run is marked failed |
| Budget would be exceeded | The run stops before the call and is marked failed with reason `budget` |
| NAS unreachable | Pre-flight checks fail jobs immediately with a clear reason |
| Redis unreachable | New jobs wait; the API reports the queue as unavailable |
| n8n unreachable | Notifications and ClickUp actions retry; approvals still work in the dashboard |
| Database unreachable | The API returns errors; the worker pauses new steps |

## Scaling

The system is built for one owner and a home server. Each service can be given more CPU or memory in Compose. Render jobs are the heaviest. If they compete with the database, move `media-worker` to its own VM, as the plan describes.

## Related

- [data-model.md](data-model.md): the tables behind this.
- [api.md](api.md): the endpoints.
- [security.md](security.md): threats and controls.
- [operations.md](operations.md): running it.
