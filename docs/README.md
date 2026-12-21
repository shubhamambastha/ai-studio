# AI Studio documentation

Start with the [project README](../README.md). This page lists everything else, grouped by what you need.

**Status values:** *Final* means agreed and ready to build from. *Draft* means written but still open to change. *Proposal* means a recommendation that needs your decision. Each document states its status at the top.

![Documentation map](images/docs-map.png)

## What to build

| Document | What it covers | Status |
|---|---|---|
| [build/README.md](build/README.md) | Build order, parts 1 to 9, ground rules, decisions | Final |
| [FEATURES.md](FEATURES.md) | Every feature with an ID, priority, and notes | Final |
| [FLOWS.md](FLOWS.md) | How work moves through the system, with approval points | Final |
| [../ai-studio-plan.md](../ai-studio-plan.md) | Architecture, stack decisions, and the original plan | Final |
| [v2/skill-engine.md](v2/skill-engine.md) | Agent Skill engine, deferred to v2 | Proposal |
| [VIDEO-EDITING-EXPERIENCE.md](VIDEO-EDITING-EXPERIENCE.md) | AI-first video editing: workspace, flow, agent and worker roles, data model | Proposal |

## How the system works

| Document | What it covers | Status |
|---|---|---|
| [architecture.md](architecture.md) | Components, data flow, trust boundaries, deployment | Draft |
| [data-model.md](data-model.md) | Tables, relationships, statuses, retention | Draft |
| [api.md](api.md) | Endpoints, conventions, errors, live events | Draft |
| [output-schemas.md](output-schemas.md) | The structure of every agent output | Draft |
| [agents.md](agents.md) | Agent catalog, tools, models, and draft instructions | Draft |
| [pipelines/youtube-pipeline.md](pipelines/youtube-pipeline.md) | YouTube ideas to approved script, as a graph | Draft |
| [pipelines/product-pipeline.md](pipelines/product-pipeline.md) | Product idea to ticket plan, as a graph | Draft |
| [pipelines/footage-pipeline.md](pipelines/footage-pipeline.md) | Footage to delivered edit package, as a graph | Draft |

## Running it

| Document | What it covers | Status |
|---|---|---|
| [configuration.md](configuration.md) | Every environment variable and config file | Draft |
| [integrations.md](integrations.md) | ClickUp, YouTube, Google Drive, Telegram, email, web search | Draft |
| [media-specs.md](media-specs.md) | Render presets, loudness, QC thresholds, file naming | Draft |
| [operations.md](operations.md) | Deploy, backup and restore, monitoring, runbooks | Draft |
| [security.md](security.md) | Threats, mitigations, approvals, secrets | Draft |
| [testing.md](testing.md) | Test levels, fixtures, regression suite, agent evaluation | Draft |

## Interface and content

| Document | What it covers | Status |
|---|---|---|
| [ui-screens.md](ui-screens.md) | Each screen: purpose, data, actions, states, mobile layout | Draft |
| [templates/brand-profile.md](templates/brand-profile.md) | Fill-in template for your brand, voice, and taste | Draft |

## Before you start

| Document | What it covers | Status |
|---|---|---|
| [checklists.md](checklists.md) | Accounts, keys, and decisions needed before building; checks before go-live | Draft |
| [glossary.md](glossary.md) | Terms used across the documents | Draft |

## Decisions

| Document | What it covers | Status |
|---|---|---|
| [adr/README.md](adr/README.md) | Index of architecture decisions | Final |
| [adr/0001-langchain-with-langgraph.md](adr/0001-langchain-with-langgraph.md) | LangChain.js and LangGraph.js, no LangSmith | Final |
| [adr/0002-ai-first-video-editing.md](adr/0002-ai-first-video-editing.md) | AI-first video editing, no NLE | Proposal |

## Keeping these up to date

- When a decision changes, add or update an ADR first, then change the documents that depend on it.
- When you change code, update the matching build document and its "Done when" checks.
- Every link is relative, so the documents work from GitHub, an editor, or a file browser.

python3 -m http.server 8765                                                                                                                               