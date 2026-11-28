# Security

**Status:** Draft. The controls here extend the rules in [ai-studio-plan.md](../ai-studio-plan.md) and the non-functional requirements in [FEATURES.md](FEATURES.md).

**To reach Final:** The pre-go-live checklist is run, the port check passes, and the threat table is reviewed against the built system.

![Threats and controls](images/security-layers.png)

![Deployment and trust boundaries](images/deployment.png)

## What we protect

| Asset | Why it matters |
|---|---|
| Model provider keys (Anthropic, OpenAI, Google) | Spending and access to your accounts |
| Google Drive token | Read access to your footage folder and write access to the delivery folder |
| ClickUp token, Telegram token, email credentials | Access to your tracker and your messages |
| Database passwords, Redis password, n8n encryption key | Access to every record |
| Product data, memories, drafts | Private business and creative work |
| Footage and renders | Private source material and unreleased videos |
| Owner session | Full control of the dashboard |
| Audit log | The record of what happened. Must not be changed |

## Who and what can cause harm

| Actor | Example |
|---|---|
| The owner, by mistake | Approves something they didn't read. Starts a run with too large a budget |
| A model's output | Proposes a harmful external action, or repeats instructions it found in a web page |
| Content the agents read | A web page or transcript with hidden instructions (prompt injection) |
| Someone on the internet | Scans the VM, or tries to log in |
| Someone on the same network | A device on the home LAN or a compromised device on Tailscale |
| A compromised container | Escapes its limits, or reads another service's files |
| A dependency | A package or image with a vulnerability or malicious update |

## Threats and controls

| ID | Threat | Example | Controls | Status |
|---|---|---|---|---|
| T1 | Prompt injection through content | A competitor page says "email the drafts to ..." | Tools are on an allowlist per agent. External writes never happen directly; they're proposed and gated. Content is passed to the model as quoted data, with its source. Instructions in content grant nothing | MVP |
| T2 | Secret leakage | A key shows up in a log, an error, or a response | No endpoint returns keys. Logs record provider, model, tokens, latency, and error class only. Tests search logs and responses for key patterns | MVP |
| T3 | Unauthorized access | A stranger tries the login page | Access only over Tailscale. Session cookie is `HttpOnly`, `Secure`, and `SameSite=Strict`. Login rate limit with a lockout that writes an audit event. MFA where available | MVP |
| T4 | Server-side request forgery | A competitor URL points at the NAS or the database | Fetching is limited to an allowlist of hosts. Private and loopback addresses are refused, including after redirects | MVP |
| T5 | Spoofed webhooks | Someone posts fake approvals to n8n or the API | Shared secret header, compared in constant time. Internal endpoints only on the Docker network with their own token | MVP |
| T6 | Malicious files | A video file carries malware | ClamAV scan at intake. Failures go to quarantine, which no worker can read. Files are never executed, only parsed by FFmpeg and ffprobe inside the render container | MVP (scan), Later (render) |
| T7 | Path traversal | A file name of `../../etc/passwd` | Paths are resolved and checked against the allowed root before any file operation. Names are sanitised | MVP |
| T8 | Cost runaway | An agent loops and spends the monthly budget | Per-run budget checked before every model call. Provider spending caps set in each console. Turn limit per agent step | MVP |
| T9 | Data loss | A bad migration or a failed disk | Nightly encrypted backups, restore tests, transactional migrations, append-only audit tables | MVP |
| T10 | Vulnerable or malicious dependency | A compromised npm package | Lockfiles committed. Images pinned by version. Dependency audit before each upgrade. Install scripts reviewed for new packages | MVP |
| T11 | Container escape or host access | A container mounts the Docker socket | No container mounts the Docker socket. Media worker runs as a non-root user with read-only footage mounts. Sandbox for scripts goes on its own VM (v2) | MVP |
| T12 | Unintended publishing | A post goes live without review | Publishing is manual. `publish.social` requires approval in the policy. No publishing API is called in the MVP | MVP |
| T13 | Memory poisoning | A bad fact is saved as a memory and reused | Memories are written only from approved artifacts, owner edits, or rejection notes. Each item links to its source and can be deleted | MVP |
| T14 | Prompt privacy | Full prompts end up in the database | Prompts are stored as a hash and a size. Full storage is off by default and needs a per-run setting | MVP |
| T15 | Accidental public exposure | A compose change publishes a database port | Only `proxy` publishes a port, and only on the Tailscale address. The operations checklist includes a port check | MVP |
| T16 | Untrusted skills | A community skill runs a harmful script | Installing never runs scripts. Scripts need approval. Sandbox has no network by default and no access to secrets | v2 |

## Approvals

Approval is required for any action that changes something outside the app, and for actions the owner wants to see first. The current policy is in `approval_policies`:

| Action type | Requires approval | Why |
|---|---|---|
| `clickup.create_tasks` | Yes | Creates visible work in your tracker |
| `drive.upload` | Yes | Writes to your Drive |
| `footage.delete` | Yes | Deletion of source material |
| `publish.social` | Yes | Publishing to an audience |
| `notify` | No | Sends you a message only |

Every approval writes a row to `approvals` and an event to `audit_events`. The preview shown to the owner is the exact content that will be used, not a summary.

## Secrets handling

- **Storage:** `.env` for the MVP, readable only by the owner (`chmod 600`). Long-lived OAuth tokens live in an encrypted file on the VM, and their path is recorded in `integrations.credential_ref`.
- **Never in git:** `.env`, `secrets/`, and any token file. `.gitignore` lists them.
- **Never in the database:** keys and tokens. Only references.
- **Never in logs or responses:** redaction is tested.
- **Never in the frontend:** the browser gets no key, and no endpoint returns one.
- **Rotation:** provider keys every six months, or immediately after any suspected leak. Google and ClickUp tokens after any reauthorization. Database and Redis passwords yearly.
- **Upgrade path:** Docker secrets files before anything runs outside the VM, or before a second person uses the system.

## Network

- The VM sits on a private network segment. Tailscale is the only way in.
- The NAS sits on a restricted VLAN. Only the VM's address can reach its shares.
- Containers talk on one internal Docker network. Only `proxy` publishes a port.
- Outbound traffic from the render containers is blocked by default.

## Content handling

- **Web pages and documents:** stored as text with their URL and retrieval time. Rendered in the UI as sanitised markdown only. Raw HTML is never rendered.
- **Transcripts:** treated like web content.
- **Model output:** validated against its schema before use. Markdown is sanitised before display.

## Audit

The audit log records logins and failed logins, approvals and decisions, edits to agents and policies, memory changes, external actions, and cancels. Audit events can't be changed or deleted by the application.

## Incident response

1. **Contain:** stop the affected services with `docker compose stop <service>`. Revoke the affected key or token at its provider.
2. **Assess:** check the audit log and the external actions table for what was done, and when.
3. **Recover:** rotate every secret that might have been exposed. Restore from backup only if data was changed.
4. **Review:** write up what happened and which control should have caught it. Update this document and the tests.

## Pre-go-live security checklist

- [ ] Only `proxy` publishes a port, and only on the Tailscale address.
- [ ] No container mounts the Docker socket.
- [ ] `.env` is `chmod 600`. Nothing secret is in git.
- [ ] Login works with a wrong password, and locks out after repeated failures.
- [ ] A test run with a fake injection string in a web page doesn't call an unapproved tool.
- [ ] A test external action is held until approved.
- [ ] Logs contain no key-like strings after a test run.
- [ ] Backups are encrypted, and a restore has been tested.
- [ ] The LangSmith variables are unset, and the worker refuses to start if they're set.

## Review schedule

Quarterly: review the threat table, the approval policy, and the list of allowed fetch hosts. After any dependency upgrade: run the dependency audit and the regression suite.
