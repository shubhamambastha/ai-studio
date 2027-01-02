# Configuration

**Status:** Draft. Lists every setting the system reads. Keep it in step with `.env.example`.

**To reach Final:** Every variable matches `.env.example` and the running services, and `docker compose config` shows no missing settings. It stays current as settings are added.

![Where settings live](images/config-map.png)

## How configuration is stored

| Kind | Where | Who can change it | In git |
|---|---|---|---|
| Secrets (keys, tokens, passwords) | `.env`, or encrypted files under `secrets/` | The owner, on the VM | Never |
| Non-secret settings | `.env` | The owner, on the VM | No, the file is ignored. The example is committed |
| Model registry | `worker/config/models.json` | The owner, in a commit | Yes |
| Approval policies | The `approval_policies` table | The owner, in the Settings screen | Seeded values in migration `006` |
| Agent configurations | The `agents` table | The owner, in the Agents screens | Seed files in `api/seed/agents/` |
| Brand templates | `media-worker/templates/*.json`, and each template's overlay folder | The owner, in a commit | Yes |
| Compose settings | `docker-compose.yml` | The owner, in a commit | Yes |

## Environment variables

Required means the service won't start without it.

### Database and cache

| Variable | Required by | Secret | Purpose |
|---|---|---|---|
| `POSTGRES_PASSWORD` | `db`, `migrate` | Yes | Owner role password. Letters and digits only |
| `DB_APP_PASSWORD` | `migrate`, `api` | Yes | API role password |
| `DB_WORKER_PASSWORD` | `migrate`, `worker` | Yes | Worker role password |
| `DATABASE_URL` | `api`, `worker`, `media-worker`, `migrate` | Yes | Connection string for the role that service uses |
| `REDIS_PASSWORD` | `redis`, `api`, `worker`, `media-worker` | Yes | Redis password |
| `REDIS_URL` | `api`, `worker`, `media-worker` | Yes | Connection string including the password |

### Application

| Variable | Required by | Secret | Purpose |
|---|---|---|---|
| `PUBLIC_ORIGIN` | `api`, `web` | No | The address the owner uses, for example the Tailscale HTTPS name |
| `SESSION_SECRET` | `api` | Yes | Signs session cookies. At least 32 random bytes |
| `OWNER_PASSWORD_HASH` | `api` | Yes | Argon2 hash of the owner password. Set with the CLI command |
| `CONFIGURED_PROVIDERS` | `api` | No | Providers that have a key, for example `anthropic,openai`. Docker Compose derives it from the worker's keys, so the API never holds them |
| `MODELS_PATH` | `api` | No | Where the model registry (`worker/config/models.json`) is mounted. Defaults to the file in the repository |
| `INTERNAL_SERVICE_TOKEN` | `api`, `worker`, `media-worker` | Yes | Shared token for internal endpoints |
| `API_URL` | `worker`, `media-worker` | No | Where the API's internal endpoints are, for example `http://api:3001/api/v1`. The worker and the media worker refuse to start without it |
| `LOG_LEVEL` | all | No | `info` by default. `debug` may print more detail. Never enable it with prompts logged |

### Model providers

| Variable | Required by | Secret | Purpose |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | `worker` | Yes | Claude models |
| `OPENAI_API_KEY` | `worker` | Yes | OpenAI models, and the embeddings |
| `GOOGLE_API_KEY` | `worker` | Yes | Gemini models |
| `OPENROUTER_API_KEY` | `worker` | Yes | Your OpenRouter key ([openrouter.md](openrouter.md)). Every seeded agent uses it |

### Observability

| Variable | Required by | Secret | Purpose |
|---|---|---|---|
| `OTEL_ENABLED` | `api`, `worker`, `media-worker` | No | `false` at first. Set `true` only with a collector |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | same, when enabled | No | Address of a local OTLP collector |
| `LANGSMITH_TRACING` | must not be set | No | Must be unset or `false`. The worker refuses to start if it's `true` |
| `LANGCHAIN_TRACING_V2` | must not be set | No | Same rule |
| `LANGSMITH_API_KEY` | must not be set | Yes | Must be unset. Not used |

### Integrations

| Variable | Required by | Secret | Purpose |
|---|---|---|---|
| `GOOGLE_DRIVE_FOLDER_ID` | `media-worker` | No | Footage folder |
| `GOOGLE_DRIVE_DELIVERY_FOLDER_ID` | `media-worker` | No | Folder for finished files |
| `DRIVE_CREDENTIALS_FILE` | `media-worker`, `api` | No | Path to the encrypted file that holds the OAuth client ID, client secret and refresh token. Written by `npm run drive-auth`. Unset: Drive jobs fail with a clear message |
| `DRIVE_CREDENTIAL_KEY` | `media-worker`, `api` | Yes | 64 hex characters (`openssl rand -hex 32`). Encrypts that file and the YouTube sign-in beside it. Keep it in `.env`, not next to the file |
| `CLICKUP_LIST_ID` | `api` | No | List that receives product tickets |
| `YOUTUBE_API_KEY` | `api` | Yes | YouTube Data API key, for the Inspiration page and `youtube_read`. Docker Compose tells the worker only that it is set (`YOUTUBE_ENABLED`) |
| `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | `api` | Secret: yes | The Google OAuth client for the YouTube channel sign-in. Unset, or only one set: Settings asks for both |
| `YOUTUBE_SCORES` | `api` | No | `on` shows the studio's own boom scores. Default `off`. YouTube has to approve it first: [integrations.md](integrations.md#youtube-data-api) |
| `VIDIQ_API_KEY` | `api` | Yes | vidIQ key for the agents' `vidiq_` tools. Empty switches them off. Docker Compose tells the worker only that it is set (`VIDIQ_ENABLED`) |
| `VIDIQ_RUN_CREDITS` | `api` | No | vidIQ credits one run may spend. Default 15, and a lookup costs 5 |
| `NOTIFY_TELEGRAM_CHAT_ID` | your n8n server | No | Chat for notifications. Set in n8n's environment, not in `.env` |
| `N8N_WEBHOOK_SECRET` | `api`, and your n8n server | Yes | Sent by the API and checked by the workflows on every webhook. The same value in both places |
| `N8N_WEBHOOK_URL` | `api` | No | Production webhook address of your n8n, such as `https://n8n.example.com/webhook`. Reachable from the api container |
| `CLICKUP_API_URL` | your n8n server | No | Tests only: points ClickUp calls at `n8n/mock-services.mjs`. Leave unset |
| `CLICKUP_TEST_LIST_ID` | `n8n/test-webhooks.mjs` | No | A throwaway list for the real-mode webhook test. Never the product list |

### Media

| Variable | Required by | Secret | Purpose |
|---|---|---|---|
| `NAS_MOUNT_PATH` | `media-worker` | No | Default `/mnt/media` |
| `SCRATCH_PATH` | `media-worker` | No | Default `/srv/ai-studio/scratch` |
| `MIN_FREE_DISK_PERCENT` | `media-worker` | No | Default `20`. A job fails before it starts if the NAS has less free space than this |
| `HYPERFRAMES_BROWSER_PATH` | `media-worker` | No | The Chromium that renders titles and lower thirds. The image sets it to `/usr/bin/chromium`. Set it yourself when you run outside the image. A template render refuses to run without it, because HyperFrames would otherwise download its own 200 MB browser |
| `HYPERFRAMES_BIN` | `media-worker` | No | Tests only: use a different HyperFrames command. Leave unset. The version in `media-worker/package-lock.json` is the one that runs |

### Budgets and limits

| Variable | Required by | Secret | Purpose |
|---|---|---|---|
| `DEFAULT_RUN_BUDGET_USD` | `api` | No | Default `2.00` for new runs |
| `MAX_RUN_BUDGET_USD` | `api` | No | Upper limit a run can be given. Default `10.00` |
| `MAX_TURNS_PER_AGENT_STEP` | `worker` | No | Default `8` |
| `MODEL_CALL_TIMEOUT_MS` | `worker` | No | Default `300000`. Each agent can override it |

## Files that aren't environment variables

| File | Purpose |
|---|---|
| `worker/config/models.json` | Allowed models: provider, model ID, prices per million tokens, context size |
| `media-worker/templates/*.json` | Brand templates: fonts, colours, intro and outro, the overlay project, caption style, loudness target |
| `media-worker/templates/<name>.overlay/` | A template's title and lower-third overlay: a HyperFrames project (HTML, vendored GSAP, font files). It must not fetch anything from the network |
| `api/seed/agents/*.md` | Seed agent instructions |
| `secrets/google-oauth-token.enc` | Encrypted Google refresh token (not committed) |
| `db/migrations/*.sql` | Schema |
| `db/grants.sql` | Roles and privileges |

## Settings in the dashboard

These are stored in the database and changed in the Settings screen:
- Approval policy for each action type.
- Default run budget (within the maximum set in the environment).
- Notification preferences: which events send a message.
- Provider availability (enabled or disabled per provider).

## Checking the configuration

- Each service checks its required variables at start and exits with a list of what's missing.
- The migration job checks the password variables before it runs.
- `docker compose config` shows the resolved Compose file. Check it doesn't print secrets before you share its output.
