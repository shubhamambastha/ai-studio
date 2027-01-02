# YouTube pipeline

**Status:** Draft. Implements [FLOWS.md Flow 1](../FLOWS.md) as a graph. The shared rules (states, retries, gates, budgets) are in FLOWS.md and are not repeated here.

**To reach Final:** Part 4 is built and this pipeline passes its acceptance checks in the regression suite.
**Workspace:** YouTube
**Pipeline name:** `youtube.ideas_to_script`
**Version:** 1

![YouTube pipeline](../images/youtube-pipeline.png)

## Purpose

Take a topic and produce one approved script, with research behind it, and a record of every decision.

## Input

| Field | Type | Required | Rules |
|---|---|---|---|
| `topic` | string | yes | 3 to 200 characters |
| `competitors` | array of URLs | no | Up to 10 channel or video URLs. Each must be on the allowlist for the YouTube reader |
| `targetMinutes` | integer | yes | 1 to 30. Default 10 |
| `notes` | string | no | Max 1,000 characters. Owner's constraints for this video |
| `budgetUsd` | decimal | no | Overrides the workspace default |

## Graph state

| Key | Type | Written by | Read by |
|---|---|---|---|
| `runId` | UUID | start | every node |
| `workspaceId` | UUID | start | every node |
| `input` | object | start | idea, research, script |
| `brandMemoryIds` | UUID array | load_context | idea, script |
| `ideasArtifactId` | UUID | idea | gate 1 |
| `chosenIdea` | object | gate 1 | research, script |
| `researchArtifactId` | UUID | research | script |
| `scriptArtifactId` | UUID | script | gate 2 |
| `reworkCount` | object, per gate | gates | nodes |
| `cancelRequested` | boolean | cancel | every node boundary |
| `spentUsd` | decimal | model calls | budget checks |
| `budgetUsd` | decimal | start | budget checks |
| `error` | object or null | failing node | persist, notify |

## Nodes

| Node | Type | Reads | Writes | Interrupt | Retry | Failure branch |
|---|---|---|---|---|---|---|
| `start` | setup | input | `runId`, `budgetUsd`, `spentUsd = 0` | no | none | none |
| `load_context` | deterministic | workspace memories | `brandMemoryIds` | no | 2 | fail run |
| `idea_researcher` | agent | input, brand memory, feedback memory | `ideasArtifactId` | no | 3 | fail step |
| `gate_1_pick_idea` | gate | `ideasArtifactId` | `chosenIdea`, or a rework note | yes | none | after 2 reworks, owner chooses approve latest or cancel |
| `competitor_analyst` | agent | `chosenIdea`, `input.competitors` | `researchArtifactId` | no | 3 | unreadable items are marked, the node still succeeds |
| `scriptwriter` | agent | `chosenIdea`, research, brand memory, rework note | `scriptArtifactId` | no | 3 | fail step |
| `gate_2_approve_script` | gate | `scriptArtifactId` | approval decision, or a rework note | yes | none | after 2 reworks, owner chooses approve latest or cancel |
| `persist_final` | deterministic | approved script | final artifact status, approval record | no | 3 | fail run |
| `notify` | action | run result | notification record | no | 3 | log and continue. The run stays done |

Every node boundary checks `cancelRequested` and the budget. Agent nodes also check the budget before each model call.

## Edges

```mermaid
flowchart TD
  start --> load_context --> idea_researcher --> gate_1_pick_idea
  gate_1_pick_idea -- "approve" --> competitor_analyst
  gate_1_pick_idea -- "reject, rework < 2" --> idea_researcher
  gate_1_pick_idea -- "reject, rework = 2" --> choice_1{"owner decides"}
  choice_1 -- "approve latest" --> competitor_analyst
  choice_1 -- "cancel" --> cancelled
  competitor_analyst --> scriptwriter --> gate_2_approve_script
  gate_2_approve_script -- "approve" --> persist_final
  gate_2_approve_script -- "reject, rework < 2" --> scriptwriter
  gate_2_approve_script -- "reject, rework = 2" --> choice_2{"owner decides"}
  choice_2 -- "approve latest" --> persist_final
  choice_2 -- "cancel" --> cancelled
  persist_final --> notify --> done
```

## Gate payloads

**Gate 1 (pick an idea):** the preview shows the ideas artifact in a list. The owner picks one by `ideas[]` index, or rejects with a note. A pick is recorded as `{ "pickedIndex": 2 }`.

**Gate 2 (approve the script):** the preview shows the script, its claims to verify, and the research sources. The owner approves, or rejects with a note.

## Outputs

| Artifact | Kind | Stored at |
|---|---|---|
| Idea list | `ideas` | Gate 1 |
| Research | `research` | After the competitor scan |
| Script | `script`, approved at gate 2 | `persist_final` |

Approved research sources are written to memory as `fact` items, each with its URL and retrieval date. The approved script's key facts are written as `decision` items, linked to the artifact.

## Failure handling

| Situation | Behaviour |
|---|---|
| A competitor URL can't be read | The item is marked `unavailable`. The run continues |
| The YouTube quota is exhausted | The competitor step fails with a clear reason. It can be retried after the quota resets, and the owner can go on without research |
| The model returns output that doesn't match the schema | One repair attempt. Then the step fails |
| Budget would be exceeded | The run stops before the call with reason `budget`. Earlier artifacts remain |
| Owner cancels | The run stops at the next boundary and is marked `cancelled` |
| Worker restarts mid-step | The step resumes from the last checkpoint |

## Acceptance checks

The regression suite (see [testing.md](../testing.md)) includes these scenarios, each run against scripted model responses:
1. Happy path: idea approved, research read, script approved. The run ends `done` with one script artifact.
2. One rework at gate 1: the second idea list is saved, and the rework note reaches the prompt.
3. Two reworks at gate 2: the forced choice appears, and "approve latest" completes the run.
4. Cancel during the scriptwriter step: the run ends `cancelled`, and no script is persisted.
5. Budget too small for the research step: the run ends `failed` with reason `budget`.
6. Competitor URL unreadable: the research artifact marks it, and the run continues.
7. Worker killed during the scriptwriter step: after restart, the run finishes without rerunning the idea step.
8. Brand memory from another workspace is never in the prompt.

## Notes for the build

- The idea and script steps use the same generic agent node with different configurations. Don't write a separate code path for each.
- The competitor step should prefer reading known channels and their uploads over search queries. The cost difference matters for the YouTube quota (see [integrations.md](../integrations.md)).

## Ideas from competitor videos

`youtube.competitor_ideas` (version 1) uses the same agents, but studies videos before it proposes ideas. It starts from the Inspiration page.

**Input:** `videos` (1 to 5 YouTube links, required), `targetMinutes` (1 to 30, default 10), `topic` (optional focus), `notes` (optional, up to 2,000 characters; the page fills in the owner's note on each video and its boom score).

```mermaid
flowchart LR
  competitor_analyst --> idea_researcher --> gate_pick_idea --> scriptwriter --> gate_script --> persist_final --> notify
```

The Competitor Analyst reads the videos' details and watches each one with `video_watch`. A video that can't be watched is described from its title and description, and the report says so. Gates, reworks and budgets work as above.
