# Checklists

**Status:** Draft. Work through the first section before you start building. Work through the second before the system first runs for real.

**To reach Final:** You have worked through both sections once and fixed any item that did not fit. It stays a living checklist.

![Checklists flow](images/checklists-flow.png)

## Before you start building

### Accounts and keys

- [ ] **Anthropic:** account created, API key created, monthly spend cap set in the console.
- [ ] **OpenAI:** account created, API key created, monthly spend cap set. Needed for embeddings even if agents use Claude.
- [ ] **Google AI (Gemini):** API key created, spend cap set, if you want Gemini agents.
- [ ] **Google Cloud project:** created for Drive and the YouTube Data API. Note the project's name and ID.
- [ ] **YouTube Data API:** enabled in that project. API key created and restricted to the YouTube Data API.
- [ ] **Google Drive:** a footage folder and a delivery folder created. Their IDs noted.
- [ ] **ClickUp:** workspace and the list for product tickets chosen. Plan tier noted, because it sets the rate limit. Personal API token created.
- [ ] **Telegram or email:** notification channel chosen. Bot created with BotFather, or SMTP details ready.
- [ ] **Web search:** decision made between the provider's built-in tool and a search API.

### Hardware and network

- [ ] **Server specs recorded:** CPU model and cores, RAM, storage, and whether there is a GPU. Write them into [build/09-video-worker.md](build/09-video-worker.md) under risks.
- [ ] **Proxmox:** the VM can be created with 4 to 8 vCPUs, 16 GB RAM, and 100 GB SSD, as the plan suggests.
- [ ] **NAS:** TrueNAS or ZimaOS chosen. Protocol chosen (NFS or SMB). Share created, with access limited to the VM.
- [ ] **Tailscale:** installed on the VM and on every device you'll use. MagicDNS name noted.
- [ ] **Storage split:** which disks hold the database, the scratch space, and the NAS shares.

### Decisions

- [ ] **MVP scope confirmed:** YouTube ideas and scripts, and product planning through the ticket plan.
- [ ] **Video phase:** confirmed as phase 2.
- [ ] **Monthly budget:** the amount you'll spend on model providers, and the default and maximum per run.
- [ ] **Approval policy:** reviewed in [security.md](security.md). Keep the defaults unless you know why you'd change them.
- [ ] **Notification events:** which events send you a message.
- [ ] **Model defaults:** the provider and model you'll start with for each agent (see [agents.md](agents.md)).

### Content

- [ ] **Brand profile:** filled in from [templates/brand-profile.md](templates/brand-profile.md). At least sections 1 to 3, 7, and 8.
- [ ] **Competitor list:** the channels you want read, with URLs.
- [ ] **Claims and sources:** section 9 of the brand profile filled in.

### Security and records

- [ ] **Password manager:** ready to hold the database passwords, the Redis password, the n8n encryption key, the session secret, and the owner password.
- [ ] **Git:** the project folder is a git repository, and `.env` and `secrets/` are ignored.
- [ ] **Backup destination:** the NAS backup folder exists, and an encryption key for `age` is created and stored safely.

## Before the first real run

### Database and services

- [ ] The database starts, and the extensions are present.
- [ ] The migration job applies every migration. Running it again applies nothing.
- [ ] Each role connects with its own password, and the API role can't change the audit tables.
- [ ] The seeded approval policies match [security.md](security.md).
- [ ] Redis requires its password. Connecting without one fails.

### Safety

- [ ] Only the proxy publishes a port, and only on the Tailscale address. Checked with `docker compose ps`.
- [ ] No container mounts the Docker socket.
- [ ] `.env` is `chmod 600`. Nothing secret is in git (`git status` and `git grep` for a key prefix).
- [ ] The worker refuses to start with a LangSmith variable set. Tested once with a dummy value.
- [ ] A test external action waits for approval and doesn't run until approved.
- [ ] A test run with an injected instruction in a fake web page doesn't call a tool it wasn't given.
- [ ] Logs from a test run contain no key-like strings.

### Behaviour

- [ ] The YouTube pipeline runs from start to the first gate, and to the end, with a small input.
- [ ] The product pipeline runs from start to the first gate, and to the end, with a small input.
- [ ] Rejecting a gate with a note reworks the step, and the note shows in the next output.
- [ ] A budget that's too small stops the run with the right reason.
- [ ] Cancelling a run stops it at the next boundary.
- [ ] Restarting the worker during a run lets the run finish without repeating finished steps.
- [ ] The regression suite passes (see [testing.md](testing.md)).

### Recovery

- [ ] A backup has been taken, encrypted, and found on the NAS.
- [ ] A restore has been tested into a throwaway container, with row counts matching.
- [ ] The monitoring checks in [operations.md](operations.md) are running, and an alert has been tested.
- [ ] The change log in [operations.md](operations.md) has its first entry.

### Documents

- [ ] Any deviation from the plan is written into the relevant document, or into a new ADR.
- [ ] The configuration reference matches the running environment.
