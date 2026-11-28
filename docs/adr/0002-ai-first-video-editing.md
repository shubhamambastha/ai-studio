# ADR 0002: AI-first video editing as an extension of the video workspace

**Status:** Proposed
**Date:** 2026-11-28

## Context

The footage pipeline already produces a cut plan, a render, and a delivery, with two approval gates ([../pipelines/footage-pipeline.md](../pipelines/footage-pipeline.md)). It does not say how you review or change an edit after the first render. A traditional editor would solve that with a timeline. That would add a large interface and compete with DaVinci Resolve, which the plan keeps as the manual finishing step.

## Decision

1. **Extend the existing video workspace.** No new application and no new service. The editing experience is part of `web`, the API, the LangGraph worker, and `media-worker`.
2. **No non-linear editor.** No multitrack timeline, drag-and-drop clip editing, manual keyframes, or manual trim handles. Resolve is not replaced.
3. **The storyboard is the main control surface.** The video preview stays central. The transcript and a conversational assistant are first-class ways to direct an edit.
4. **An Editing Agent proposes structured operations.** It extends the Rough-Cut Planner. It never touches media files, and it has no write tools. Operations come from a fixed, typed set, and the worker rejects unknown ones.
5. **The Video Worker executes approved operations only.** It is the existing `media-worker`: FFmpeg for media processing, HyperFrames for motion graphics, and Remotion only where a template needs it. Rendering never runs in the API process or the LangGraph process.
6. **Edit plans are versioned and immutable.** A change creates a new version with a parent. Restoring an old version creates a new version. Previous versions and renders are never silently discarded, and original footage is never overwritten.
7. **Nothing runs before confirmation.** The owner confirms proposed changes before a preview render. Final export, publishing, and external uploads need explicit approval, through the existing `approvals` table.
8. **Reuse existing tables.** New tables cover projects, scenes, transcript segments, requests, plans, versions, operations, reviews, and renders. Runs, approvals, assets, and external actions are reused.
9. **Preserve natural speech.** The agent flags silences and suggests cuts. It does not remove every pause on its own.
10. **Your own B-roll first.** The agent searches your B-roll library on the NAS before suggesting external stock footage.
11. **Scope: MVP.** Milestones A to D are part of the MVP, inside part 9 (decided 2026-11-28).

## Consequences

- **Easier:** reviewing and changing an edit by talking about it. A traceable history of what changed and why. No timeline to build.
- **Harder:** the operation set must be designed carefully, because it is the only way the agent changes a video. Versions and previews use NAS space, so retention rules need a decision. Previews must render fast enough to feel interactive.
- **Must be true:** the media worker and queue from part 9 work. The agent runtime from part 4 works. The API has endpoints for requests, versions, operations, and renders. The UI can play a preview and show cards.

## Relation to existing decisions

None of the accepted decisions change. In particular:

- ADR 0001 stands. The Editing Agent is a LangGraph node that uses the provider layer.
- The API is still the only writer of product records. The worker and media worker write through internal endpoints.
- Remotion or HyperFrames: the earlier decision was one engine per template family, picked after a proof of concept. On 2026-11-28 the owner decided to allow both: HyperFrames for motion graphics and Remotion where a template needs React. This is a deliberate change to that earlier decision, recorded in the plan's choice note and in part 9. The proof of concept still compares them, but it no longer has to pick one.
- The footage pipeline's gate 1 (cut plan) and gate 2 (preview) stay as the approval record. The editing loop happens between them.

## Alternatives considered

- **A browser timeline editor.** Rejected: it is a large build, and it replaces Resolve instead of complementing it.
- **Letting the model call FFmpeg directly.** Rejected: unsafe, hard to review, and impossible to trace.
- **Separate tables for render jobs and video approvals.** Rejected: `video_renders` carries job state, and `approvals` already records decisions.
- **A new service for editing.** Rejected: the existing services already cover every responsibility.

## Decisions made on 2026-11-28

MVP scope. One short run per confirmed change. HyperFrames and Remotion both allowed. FFmpeg scene detection and cloud transcription. Previews at 960 × 540, kept 30 days. Comparison lists operation differences first. B-roll in `broll/` with AI-written tags. The initial operation set is approved. No open questions remain.

## Related

[../VIDEO-EDITING-EXPERIENCE.md](../VIDEO-EDITING-EXPERIENCE.md), [../pipelines/footage-pipeline.md](../pipelines/footage-pipeline.md), [../build/09-video-worker.md](../build/09-video-worker.md), [../data-model.md](../data-model.md), [../../ai-studio-plan.md](../../ai-studio-plan.md)
