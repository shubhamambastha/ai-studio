# V2: Agent Skill Engine

**Status:** deferred to v2. Not part of the MVP (build parts 1 to 5) or Next (part 6).
**Goal:** make AI Studio compatible with community Agent Skills, so you can install, manage, configure, test, and assign skills to agents. The platform must not depend on Claude Code or any other AI coding environment.

This is an enhancement to a working platform, not a rebuild. It depends on the API, the LangGraph worker, and the UI from the MVP.

![V2 skill engine](../images/skill-engine.png)

## Why v2

- It needs the API, the worker, and the UI first.
- Scripts need a sandbox host, which isn't planned until the hardware is known.
- Instruction-only skills (no scripts) can ship before the sandbox exists.

## Skill format

Use the open Agent Skills format. A skill is a folder:

```
skill-name/
├── SKILL.md          instructions and metadata (required)
├── scripts/          optional: Python, JavaScript, or shell
├── references/       optional: documentation loaded on demand
└── assets/           optional: templates and other files
```

- Nested folders are allowed.
- Most skills have no scripts. Don't assume every skill is executable.
- Use the official field rules. Confirm the `name` and `description` limits against the specification before writing the validator.

## Requirements

### SK-I: Installation

| ID | Requirement |
|---|---|
| SK-I-01 | Install from a public GitHub repository URL |
| SK-I-02 | Install one skill from a repository that contains several |
| SK-I-03 | Upload a ZIP containing a skill folder |
| SK-I-04 | Create a custom skill in the dashboard |
| SK-I-05 | Update an installed skill from its original repository |

GitHub installs:
- Clone or download the repository, then find every valid `SKILL.md`.
- Let the owner choose which skills to install.
- Keep scripts, references, and assets intact.
- Record the repository URL and the commit SHA.
- Detect duplicate installations.
- Support update and rollback.
- **Never execute scripts during installation.**

### SK-L: Library dashboard

- Show: name, description, author or source, installation source, version, installation date, assigned agents, enabled status.
- Actions: install, view details, preview `SKILL.md`, browse scripts and resources, test, assign to agents, enable or disable, update, uninstall.
- Filters: workspace, category, installation source.

### SK-LD: Loader service

A reusable service that:
1. Discovers installed skills.
2. Parses `SKILL.md` metadata.
3. Validates the folder structure.
4. Reads instructions on demand.
5. Loads references only when needed.
6. Exposes resources to LangGraph agents.
7. Supports per-skill configuration.
8. Tracks versions and execution history.

**Progressive loading:** start with name, description, and metadata. Load the full `SKILL.md` only when a skill is selected. Load supporting files only when required. Never put every installed skill into an agent's prompt.

### SK-G: LangGraph integration

Agents can:
- Discover the skills assigned to them.
- Load the instructions for the relevant skills.
- Follow the procedures.
- Read reference files.
- Call approved executable tools.
- Combine compatible skills when it makes sense.

Assignment is explicit. An agent sees only the skills assigned to it. Skills are reusable across agents and workspaces. Agent code never hardcodes a skill.

Example assignments from the spec:

| Agent | Skills |
|---|---|
| YouTube Scriptwriter | `yt-script`, `yt-retention`, `my-youtube-brand` |
| YouTube SEO | `yt-seo`, `youtube-competitor-research` |
| Video Editing | `yt-edit`, `remotion-skills`, `ffmpeg-editing` |
| Product Manager | `product-research`, `prd-generator`, `user-story-generator` |

### SK-S: Script execution

- Each script runs in its own isolated container, never in the backend process.
- CPU, memory, and time limits on every run.
- Filesystem access limited to the skill's folder and the workspace's approved folders.
- No application secrets, and no access to the host filesystem.
- Network off by default. Enable it per skill, with approval.
- Capture stdout, stderr, and the exit code. Write an execution log for each run.
- Structured inputs and outputs.
- Scripts with side effects require explicit permission before they run.

### SK-C: Configuration

Skills declare what they need:
- API keys, environment variables, required executables, external services, input parameters, and output formats.
- Secrets use the platform's secrets approach. Never store keys in `SKILL.md` or send them to the frontend.
- Before a skill is enabled, show any missing dependencies or configuration.

### SK-D: Database

Add these tables. Don't replace existing ones.

| Table | Purpose | Key columns |
|---|---|---|
| `skill_sources` | Where a skill came from | `kind` (github, zip, custom), `repo_url`, `ref`, `last_checked_at` |
| `skills` | Installed skill, shared across workspaces | `name`, `description`, `category`, `source_id`, `enabled`, `installed_at` |
| `skill_versions` | One row per installed version, for rollback | `skill_id`, `commit_sha`, `content_hash`, `path`, `is_active` |
| `agent_skill_assignments` | Which agent may use which skill | `agent_id`, `skill_id`, `version_policy`, `enabled` |
| `skill_configurations` | Declared configuration and secret references | `skill_id`, `key`, `kind` (secret, env, param), `secret_ref`, `required` |
| `skill_execution_logs` | Each script or tool run | `skill_version_id`, `run_id`, `step_id`, `script_path`, `exit_code`, `stdout_ref`, `stderr_ref`, `status`, `started_at`, `finished_at` |

Relationships: assignments link to `agents`. Execution logs link to `runs` and `steps`. Skills are global, so one installation serves every workspace that assigns it.

Migrations preserve existing data.

### SK-W: Workflows

Workflow definitions reference agent IDs and skill IDs. They never embed skill instructions.

Example, YouTube production:
1. Research agent loads research skills.
2. Competitor analyst loads competitor-analysis skills.
3. Scriptwriter loads scriptwriting and brand skills.
4. Fact-checker loads verification skills.
5. Editing agent loads editing skills.

Existing workflows keep working without changes.

## Constraints

- Hermes is not a mandatory dependency.
- LangGraph stays the orchestrator. n8n stays the integration layer.
- PostgreSQL and the existing memory implementation are reused.
- No new agent framework.
- The dashboard and workspaces aren't rebuilt.
- No hardcoded skills in agent code.
- The skill engine is modular and testable on its own.
- Existing agents and workflows keep working.

## Agent tools

Agents get four tools. Each one checks the agent's assignments first. Skill tools may be LangChain tools where that helps, or native TypeScript tools otherwise. Skills don't have to be written for LangChain (see ADR 0001).

| Tool | Returns | Notes |
|---|---|---|
| `list_skills` | Name and description of each assigned, enabled skill | Used for discovery |
| `load_skill` | The full `SKILL.md` | Loaded only when the agent selects a skill |
| `read_skill_file` | One file from inside the skill's folder | Path checks reject anything outside the folder |
| `run_skill_script` | Exit code, stdout, stderr | Passes an approval gate, then runs in the sandbox |

## Decisions to settle before the build

1. **Sandbox host.** Recommended: a separate VM with its own Docker. The API calls it over the internal network. No app container gets a Docker socket.
2. **Script approval.** Recommended: every script run needs your approval at first. Add an allowlist later, once you've reviewed skills.
3. **Skill secrets.** Recommended: Docker secret files on the VM, referenced by name from `skill_configurations`.
4. **Projects.** The spec links skills to projects, but the schema has no `projects` table. Add it in the v2 migration, or drop the link.
5. **Repository inspection.** Inspect the `youtube-agent-skill` repository, read-only, before any code. List its skills, scripts, references, and dependencies. Don't assume compatibility.
6. **Field limits.** Confirm the `name` and `description` rules against the official specification.

## V2 build parts

Build the GitHub install and the LangGraph integration first. Marketplace features come last.

| Part | Scope | Needs sandbox |
|---|---|---|
| V2-1 | Skill library: migrations, GitHub install with selection, ZIP upload, validation, duplicate detection, versions | No |
| V2-2 | Loader and the four agent tools, with progressive loading and assignment checks. Instruction-only skills | No |
| V2-3 | Dashboard section: list, filters, details, `SKILL.md` preview, file browser, assign, enable or disable, uninstall | No |
| V2-4 | Update and rollback from the original repository | No |
| V2-5 | Required configuration and missing-dependency checks, using secret references | No |
| V2-6 | Sandbox host and the script runner: limits, network off, logs, approval gate | Yes |
| V2-7 | Test-skill action and execution-log views | Yes |
| V2-8 | Workflow references to skill IDs, and regression tests for existing workflows | No |
| V2-9 | Acceptance test on the YouTube repository | Yes, for scripts |

## Acceptance criteria

1. A user can install a skill from GitHub.
2. A user can upload a custom skill.
3. `SKILL.md` is parsed correctly.
4. Supporting files are discoverable.
5. An agent loads an assigned skill at runtime.
6. Several agents can reuse the same skill.
7. Python helper scripts run in isolated containers.
8. Execution logs are available.
9. Skills can be updated and disabled.
10. Existing workflows show no regressions.

Tests cover discovery, loading, assignment, and execution, and existing workflows get regression runs.
