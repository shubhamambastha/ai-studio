# Architecture decision records

An ADR records one significant decision, why it was made, and what follows from it. Decisions that aren't significant enough for an ADR are recorded in the plan's decision section ([../../ai-studio-plan.md](../../ai-studio-plan.md)).

![ADR lifecycle](../images/adr-lifecycle.png)

## Index

| Number | Title | Status | Date |
|---|---|---|---|
| [0001](0001-langchain-with-langgraph.md) | LangChain.js for model integrations, LangGraph.js for orchestration, no LangSmith | Accepted | 2026-11-28 |
| [0002](0002-ai-first-video-editing.md) | AI-first video editing as an extension of the video workspace | Proposed | 2026-11-28 |

## Related decision records

- [../../ai-studio-plan.md](../../ai-studio-plan.md), "Decision 2026-11-28: keep the original stack". Covers the stack as a whole.
- [../v2/skill-engine.md](../v2/skill-engine.md). Covers the v2 skill engine. Its decisions are still proposals.

## Statuses

- **Proposed:** written and under discussion.
- **Accepted:** agreed, and in effect.
- **Superseded:** replaced by a later ADR. Link to the replacement, and keep the record.
- **Rejected:** considered and not adopted. Keep the record, with the reason.

## Writing a new ADR

1. Use the next number, with four digits and a short slug, for example `0002-embedding-model.md`.
2. Use these sections:
   - **Status**, **Date**
   - **Context:** the situation and the constraints.
   - **Decision:** what was decided, in plain statements.
   - **Consequences:** what gets easier, what gets harder, and what must now be true.
   - **Alternatives considered:** briefly, with the reason each was not chosen.
   - **Related:** links to the documents this changes.
3. Add it to the index above.
4. Update each document it affects, in the same change.
5. Never edit an accepted ADR's decision. Supersede it with a new one instead.
