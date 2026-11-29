# Product pipeline

**Status:** Draft. Implements [FLOWS.md Flow 3](../FLOWS.md) as a graph. The shared rules are in FLOWS.md and are not repeated here.

**To reach Final:** Part 4 is built and this pipeline passes its acceptance checks, including the plan checks.
**Workspace:** Products
**Pipeline name:** `product.idea_to_tickets`
**Version:** 1

![Product pipeline](../images/product-pipeline.png)

## Purpose

Take a product idea through research, a stack choice, a PRD, user stories, and a ticket plan. Each stage is approved before the next one starts. After the last gate the approved plan is created in ClickUp as a separate, approved action (`act_clickup`).

## Input

| Field | Type | Required | Rules |
|---|---|---|---|
| `idea` | string | yes | 10 to 2,000 characters |
| `targetUsers` | string | yes | Max 500 characters |
| `constraints` | string | no | Budget, platform, timeline, team. Max 1,000 characters |
| `existingStack` | string | no | Anything already in use |
| `budgetUsd` | decimal | no | Overrides the workspace default |

## Graph state

| Key | Type | Written by | Read by |
|---|---|---|---|
| `runId`, `workspaceId`, `budgetUsd`, `spentUsd` | as in the YouTube pipeline | start | every node |
| `briefArtifactId` | UUID | intake | market, stack, PRD, stories, tickets |
| `marketArtifactId` | UUID | market_researcher | stack, PRD |
| `stackArtifactId` | UUID | stack_advisor | gate 1 |
| `chosenStack` | object | gate 1 | PRD |
| `prdArtifactId` | UUID | product_manager | gate 2 |
| `storiesArtifactId` | UUID | story_writer | tickets |
| `ticketsArtifactId` | UUID | ticket_planner | gate 3 |
| `reworkCount` | object, per gate | gates | nodes |
| `cancelRequested` | boolean | cancel | every node boundary |
| `error` | object or null | failing node | persist, notify |

## Nodes

| Node | Type | Reads | Writes | Interrupt | Retry | Failure branch |
|---|---|---|---|---|---|---|
| `start` | setup | input | run fields | no | none | none |
| `intake` | deterministic | input | `briefArtifactId` (kind `brief`) | no | 2 | fail run |
| `market_researcher` | agent | brief | `marketArtifactId` | no | 3 | fail step |
| `stack_advisor` | agent | brief, market, `existingStack` | `stackArtifactId` | no | 3 | fail step |
| `gate_1_choose_stack` | gate | `stackArtifactId` | `chosenStack`, or a rework note | yes | none | after 2 reworks, owner chooses |
| `product_manager` | agent | brief, market, `chosenStack` | `prdArtifactId` | no | 3 | fail step |
| `gate_2_approve_prd` | gate | `prdArtifactId` | decision, or a rework note | yes | none | after 2 reworks, owner chooses |
| `story_writer` | agent | approved PRD | `storiesArtifactId` | no | 3 | fail step |
| `ticket_planner` | agent | stories | `ticketsArtifactId` | no | 3 | fail step. Plan checks run here |
| `gate_3_approve_tickets` | gate | `ticketsArtifactId` and the check report | decision, or a rework note | yes | none | after 2 reworks, owner chooses |
| `act_clickup` | external action | approved tickets, user stories | `clickup_result` artifact (list ID, and each task's ID and link) | yes, if the `clickup.create_tasks` policy asks | 3 | fail step. Tasks already created are not made again |
| `persist_final` | deterministic | approved tickets | final artifact status, approval record | no | 3 | fail run |
| `notify` | action | run result | notification record | no | 3 | log and continue |

Every node boundary checks `cancelRequested` and the budget.

## Plan checks (in `ticket_planner`)

Before gate 3, the node runs deterministic checks and shows the result in the preview:
- Every story is covered by at least one ticket.
- Every ticket's `epicId` and `storyIds` exist.
- `dependsOn` references existing tickets and has no cycle.
- Estimates use the allowed set.
- No two tickets have the same title.

A failed check is shown as a list. The owner can reject with a note, which reworks the planner, or approve anyway with the failures acknowledged.

## Edges

```mermaid
flowchart TD
  start --> intake --> market_researcher --> stack_advisor --> gate_1_choose_stack
  gate_1_choose_stack -- "approve" --> product_manager
  gate_1_choose_stack -- "reject, rework < 2" --> stack_advisor
  gate_1_choose_stack -- "reject, rework = 2" --> choice_1{"owner decides"}
  choice_1 -- "approve latest" --> product_manager
  choice_1 -- "cancel" --> cancelled
  product_manager --> gate_2_approve_prd
  gate_2_approve_prd -- "approve" --> story_writer
  gate_2_approve_prd -- "reject, rework < 2" --> product_manager
  gate_2_approve_prd -- "reject, rework = 2" --> choice_2{"owner decides"}
  choice_2 -- "approve latest" --> story_writer
  choice_2 -- "cancel" --> cancelled
  story_writer --> ticket_planner --> gate_3_approve_tickets
  gate_3_approve_tickets -- "approve" --> persist_final
  gate_3_approve_tickets -- "reject, rework < 2" --> ticket_planner
  gate_3_approve_tickets -- "reject, rework = 2" --> choice_3{"owner decides"}
  choice_3 -- "approve latest" --> persist_final
  choice_3 -- "cancel" --> cancelled
  persist_final --> notify --> done
```

## Outputs

| Artifact | Kind | When |
|---|---|---|
| Brief | `brief` | Intake |
| Market research | `market_research` | After market research |
| Stack options | `stack_options` | Gate 1 |
| PRD | `prd` | Gate 2 |
| User stories | `user_stories` | After story writing |
| Ticket plan | `ticket_batch` | Gate 3 |

Approved competitor URLs go to memory as `fact` items. Approved decisions (the stack, the PRD goals and non-goals) go to memory as `decision` items.

## Failure handling

| Situation | Behaviour |
|---|---|
| A competitor page can't be read | Marked in the research, the run continues |
| The planner's output fails the schema | One repair attempt, then the step fails |
| Plan checks fail | Shown at gate 3. Owner rejects or acknowledges |
| Budget would be exceeded | Run stops with reason `budget`. Earlier artifacts remain |
| Cancel | Stops at the next boundary |

## Acceptance checks

1. Happy path: all three gates approved. The run ends `done` with a ticket batch artifact.
2. Rework at gate 1 changes the stack artifact, and the chosen stack is recorded.
3. Two reworks at gate 2, then "approve latest": the stories use that PRD.
4. A story with no ticket fails the plan check, and the failure appears in the gate 3 preview.
5. A dependency cycle is detected and reported.
6. Cancel during story writing: no ticket batch is saved.
7. Budget too small for market research: the run fails with reason `budget`.
8. Worker restart during the PRD step: the run resumes without repeating market research.
9. Memory from the YouTube workspace is never in the product prompts.

## Notes for the build

- The ticket batch is the input to the ClickUp action (`act_clickup`, `worker/src/clickup.ts`). The action uses the approved batch exactly, and its idempotency key is derived from the run, the step, and the batch hash. Each epic that has tickets becomes a parent task, and each ticket a subtask of its epic, with story points, `bug` or `spike` and its labels as tags, and its stories and dependencies written into the description (ClickUp dependencies are not set).
- The step shows the exact task list for approval before anything is sent. Declining it skips the step, creates nothing, and still finishes the run, because the plan itself was approved at gate 3. Turning off approval for `clickup.create_tasks` removes the second gate.
- If some tasks fail, the step retries (3 tries) and the API sends only the failed ones, under the parents that now exist. Out of tries, the run fails with the first reason, and retrying the step finishes the rest.
- "Shipping" is out of scope for this pipeline. Coding agents are a later feature (see [agents.md](../agents.md) and [v2/skill-engine.md](../v2/skill-engine.md)).
