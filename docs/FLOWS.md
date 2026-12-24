# AI Studio: Flows

**Status:** Final for the MVP flows, including Flow 4 (footage).

This document describes how work moves through the system. Feature IDs refer to [FEATURES.md](FEATURES.md). Each flow lists its trigger, its steps, where a human approves, what it outputs, and what happens on failure. The LangGraph node names are included so the API and the graph stay consistent.

![Run lifecycle (states)](images/run-lifecycle.png)

![Approval gate (sequence)](images/approval-gate.png)

## Shared rules

These apply to every flow.

**States**
- Run: `queued`, `running`, `waiting_approval`, `done`, `failed`, `cancelled`.
- Step: `queued`, `running`, `waiting_approval`, `done`, `failed`, `skipped`.
- Approval: `pending`, `approved`, `rejected`.

**Approval gates**
- A gate sets the run to `waiting_approval` and stores its state in Postgres. No process stays open while waiting.
- A decision writes an approval row, records an audit event, and resumes the LangGraph thread from its checkpoint.
- Rejecting a gate either reworks the step with your note, up to 2 reworks per gate, or cancels the run.

**Retries**
- A failed step retries up to 3 times with backoff. Every retry reuses the same idempotency key, so external actions never run twice.
- If the step still fails, the run becomes `failed` with a reason. You can retry that step, which keeps earlier outputs, or cancel the run.

**External actions**
- Anything that creates or changes something outside the app (ClickUp tasks, Drive uploads, notifications) shows a preview first, goes through a gate, and then runs with an idempotency key.
- The result, including the external ID, is saved, and an audit event is written.

**Source of truth**
- Product records (runs, steps, approvals, artifacts, memories) live in Postgres.
- LangGraph checkpoints hold only the workflow position. They are not the record of what happened.

**Spend limits**
- Each run has a budget. If it is exceeded, the run stops and is marked `failed` with reason `budget`.

## Flow 1: YouTube ideas to approved script (MVP)

Features: YT-01, YT-02, YT-03, ME-01, ME-02, AP-01, AP-02, RN-01 to RN-05.

**Trigger:** you start "YouTube: ideas to script" with a topic, plus optionally a list of competitor channels or videos.

```mermaid
flowchart LR
  A["load_context"] --> B["idea_researcher"]
  B --> G1{"Gate 1: pick idea"}
  G1 -- approve --> C["competitor_analyst"]
  G1 -- reject --> B
  C --> D["scriptwriter"]
  D --> G2{"Gate 2: approve script"}
  G2 -- approve --> E["persist_final"]
  G2 -- reject --> D
  E --> F["notify"]
```

**Steps**
1. `load_context`: load the brand profile memories for this workspace.
2. `idea_researcher`: produce 5 to 8 ideas, each with a rationale. Save as artifact kind `ideas`.
3. Gate 1: you pick one idea. Rejecting all of them sends the notes back to step 2.
4. `competitor_analyst`: for each competitor item you listed, collect the title, topic, publish date, and URL. Items that cannot be read are marked unavailable and listed in the output. Save as artifact kind `research`, and save each source as a memory with its URL and retrieval date (ME-02).
5. `scriptwriter`: write an outline, then the full script. Each factual claim cites a research source, or is marked as your opinion. Save as artifact kind `script`.
6. Gate 2: you approve the script. Rejecting it sends the notes back to step 5.
7. `persist_final`: mark the script artifact as approved and write the audit event.
8. `notify`: send a notification if a channel is set. Otherwise the result appears in the inbox.

**Output:** an approved script with its research and sources attached.

**Failure:** an unreachable competitor item is marked unavailable and the flow continues. A provider error retries the step, then fails the run.

## Flow 2: Approved script to shot list and Instagram drafts (Next)

Features: YT-04, IG-01, IG-02, YT-09.

**Trigger:** you press "Make shot list" or "Make Instagram drafts" on an approved script.

**Steps**
1. `shot_list_writer`: produce a shot list from the script, with scene, location, and shot type. No approval needed; it is a checklist.
2. `repurposer`: produce 3 caption options, 5 hook options, and a CTA, all taken from the approved script.
3. Gate: you approve the drafts. Rejecting sends the notes back to step 2.
4. `persist_final`: mark the drafts as approved. The YouTube publish checklist (YT-09: title, description, thumbnail brief) is generated last.

**Built so far:** steps 2 to 4 for Instagram, without YT-09, as the pipeline `instagram.script_to_drafts`. Start it from an approved script's page or from the Instagram workspace. The run input names the script (`scriptArtifactId`), and a script that is not approved is refused. The drafts carry their own checklist (`publishChecklist`). The shot list is not built.

**Output:** a shot list, plus Instagram drafts and a publish checklist. Publishing stays manual.

## Flow 3: Product idea to ticket plan (MVP)

Features: PD-01 to PD-06, AP-01, AP-02, ME-02, ME-03.

**Trigger:** you start "Products: idea to tickets" with the idea, target users, and constraints.

```mermaid
flowchart LR
  A["intake"] --> B["market_researcher"]
  B --> C["stack_advisor"]
  C --> G1{"Gate 1: choose stack"}
  G1 -- approve --> D["product_manager"]
  G1 -- reject --> C
  D --> G2{"Gate 2: approve PRD"}
  G2 -- approve --> E["story_writer"]
  G2 -- reject --> D
  E --> F["ticket_planner"]
  F --> G3{"Gate 3: approve ticket plan"}
  G3 -- approve --> H["persist_final"]
  G3 -- reject --> F
```

**Steps**
1. `intake`: save the idea, users, and constraints as artifact kind `brief`.
2. `market_researcher`: list competitors with sources, the gaps they leave, and the risks. Sources are saved to memory.
3. `stack_advisor`: propose 2 or 3 stack options, each with trade-offs, and recommend one.
4. Gate 1: you choose the stack. Rejecting sends the notes back to step 3.
5. `product_manager`: write the PRD: problem, users, goals, requirements, non-goals, risks, open questions.
6. Gate 2: you approve the PRD. Rejecting sends the notes back to step 5.
7. `story_writer`: write user stories with acceptance criteria, grouped by epic.
8. `ticket_planner`: turn the stories into epics and tickets, with dependencies and estimates. Show the full plan as a preview.
9. Gate 3: you approve the ticket plan. Rejecting sends the notes back to step 8.
10. `persist_final`: save the ticket plan as artifact kind `ticket_batch`. Creating the ClickUp tasks is a separate external action (Flow 6), added in Next.

**Output:** a PRD, user stories, and an approved ticket plan, ready to create in ClickUp.

## Flow 4: Footage to edit package

Features: YT-05 to YT-08. This matches the footage-to-edit-package diagram in [diagrams/](../diagrams/).

**Trigger:** you submit a Drive item or a NAS folder for an approved video idea.

**Steps**
1. `validate_and_scan`: check ownership, file types, size, and malware. A failed file goes to `quarantine` and you are notified.
2. `ingest`: copy the files to a per-job workspace on the local SSD, probe them, and create proxies.
3. `cut_plan`: build a cut plan from the transcript, with source timecodes. Silences, filler words, and retakes are flagged. Scene hints are optional and only suggest cuts.
4. Gate 1: you approve the cut plan.
5. `render`: assemble the cut with a fixed FFmpeg template and the brand template. Run QC: duration, loudness, black frames, and output metadata.
6. Gate 2: you approve the preview.
7. `deliver`: upload the render to Drive or save it to NAS, then notify you.

**Manual handoff:** if you want a finishing pass in DaVinci Resolve, the render package is exported for you to import. Resolve is not controlled by the system.

**Failure:** a failed QC check stops the run and shows which check failed. You can fix the cut plan and re-render.

## Flow 5: Approval and rework (all gates)

Applies to every gate in every flow.

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> approved: approve
  pending --> rework: reject with note
  rework --> pending: step reruns with note
  rework --> cancelled: second rework limit reached and you cancel
  approved --> [*]
  cancelled --> [*]
```

**Rules**
- On rework, the step receives your note as a reviewer input. It also receives its rejected output, marked as a draft to revise and not as a source of facts, so it can keep what the note doesn't mention.
- After 2 reworks on the same gate, the run waits for you to choose: approve the latest output, or cancel the run.
- Each decision writes an approval row, with the actor and time, and an audit event.

## Flow 6: External action (ClickUp, Drive, notifications)

Features: PD-07, YT-08, IN-01, IN-02, IN-03.

1. Build a preview of exactly what will be created or changed.
2. Gate: you approve the preview.
3. Execute with an idempotency key derived from the run and step.
4. Save the external ID and the response.
5. Write an audit event.

If step 3 fails, the retry uses the same key, so a task is never created twice.

## Flow 7: Failure, retry, cancel, and restart

- **Step failure:** retry up to 3 times with backoff. Then the run is `failed`, you are notified, and you can retry the step or cancel the run.
- **Retry a step:** re-runs that step only. Earlier outputs are kept.
- **Cancel:** the run stops at its next checkpoint. An in-flight model call finishes or is abandoned. The run is marked `cancelled`.
- **Host restart:** runs that were `running` are re-queued from their last checkpoint. Completed steps are not run again.

## Flow 8: Memory read and write

**Read:** when an agent runs, its prompt receives the brand profile and the relevant research memories from the same workspace, up to a size limit. Memories from other workspaces are never included.

**Write:** only from three sources:
1. An approved artifact (its key facts and sources).
2. An edit you make in the Memory screen.
3. A rejection note (Next).

Raw agent output is never written to memory. Each memory keeps a link to the artifact it came from, so you can trace and delete it.

## Flow 9: Create or edit an agent

Features: AG-02, AG-03, AG-05, AG-06.

1. You fill in the form: name, purpose, system prompt, provider, model, allowed tools, and memory scope.
2. The API validates it: the provider is configured, the model is known to that provider, every tool is on the server allowlist, and the prompt is within the size limit.
3. The agent is saved. Editing it changes only future runs. Each run stores a snapshot of the agent's configuration in its step input, so past runs stay reproducible.
4. Test on sample input (Next, AG-04).
5. Enable it for use in pipelines.

**Switching models:** change the provider and model, run a test, then use it. Compare outputs on a few saved examples before switching a live agent.

## How the flows map to LangGraph

- One graph per pipeline. The thread ID is the run ID (`runs.thread_id`).
- Nodes are: agent steps (`idea_researcher`, `scriptwriter`, and so on), gates (`await_approval`), external actions (`act_clickup`, `act_drive`), persistence (`persist_final`), and notifications (`notify`).
- Gates are LangGraph interrupts. The approval endpoint queues a resume job, and the worker resumes the thread with the decision.
- Graph state holds IDs and short summaries. Long text lives in artifacts.
- The API is the only component that writes product records. The worker writes steps and artifacts through the API's internal endpoints (see [build/02-api-nestjs.md](build/02-api-nestjs.md)).

## Flow 10: Editing loop after the first preview

Features: YT-10 to YT-15. Design: [VIDEO-EDITING-EXPERIENCE.md](VIDEO-EDITING-EXPERIENCE.md). This loop runs between gate 1 and gate 2 of Flow 4. It does not change those gates.

1. You review the storyboard, the transcript, and the preview.
2. You ask for a change in the assistant, or select transcript text.
3. The Editing Agent proposes typed operations and names the affected scenes.
4. You confirm. A new edit-plan version is created.
5. The Video Worker renders a preview of that version.
6. You compare versions, restore one, or ask for more changes.
7. You approve the final version. The final render is made and delivered.

The agent never edits media. Rendering runs in the Video Worker. Versions and previous renders are kept.
