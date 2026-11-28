# AI-first video editing experience

**Status:** Proposal. This extends the footage pipeline and the media worker. It does not replace them. The decision is in [adr/0002-ai-first-video-editing.md](adr/0002-ai-first-video-editing.md). The build order is in [build/README.md](build/README.md), under "Video editing milestones".

## Product vision

You direct the edit by watching and talking, not by cutting. The workspace shows the video, a storyboard of scene cards, the transcript, and an assistant. You ask for a change in plain language. The Editing Agent turns the request into structured operations, you confirm them, and the Video Worker renders a new preview. Every result is a new version. Nothing is overwritten.

This is **not** a non-linear editor. It has no multitrack timeline, no drag-and-drop clip editing, no keyframe controls, and no manual trim handles. It does not replace DaVinci Resolve. If you want a finishing pass, the render package is still handed to Resolve by hand, as in [FLOWS.md](FLOWS.md), Flow 4.

![The end-to-end editing flow, from footage to final render](images/video-editing-flow.png)

## Workspace layout

The video preview stays central. The storyboard is the main control surface. The transcript and the assistant sit beside it, and version history runs along the bottom.

![Wireframe of the editing workspace](images/video-editing-wireframe.svg)

| Area | What it does |
|---|---|
| **Video preview** | Plays the selected version. Play, pause, seek, and jump to a timestamp. Shows which version you are viewing. Jumping from a scene card or a transcript line moves the preview to that point. |
| **AI storyboard** | One card per scene: thumbnail, number and time range, transcript or summary, editing decisions, effects and graphics, B-roll references, and a status (`unchanged`, `modified`, `pending review`, `approved`). Select a card and ask for a change. |
| **Transcript** | Timestamped text. Select a sentence or paragraph and ask the agent to remove it, shorten it, improve pacing, add emphasis, add a zoom, insert B-roll, highlight it, or add an animated graphic. Each line maps to source footage and to edit-plan segments. |
| **Assistant** | A persistent panel for instructions. It shows the proposed changes and the affected scenes before anything runs. |
| **Version history** | V1, V2, V3 and so on. Compare, view changes, restore, or create a new version. Nothing is deleted. |

### Example requests

- "Make this section shorter and add a subtle zoom when I mention Proxmox."
- "Add an animated Proxmox architecture diagram after I explain virtual machines."
- "Remove the repeated explanation in this section."
- "Add B-roll showing a home server rack."
- "Make the captions cleaner and more readable."

## User interaction flow

1. You upload or select footage.
2. The Video Worker analyses the footage, the audio, the scenes, and the speech. Scene changes come from FFmpeg scene detection, and speech from a cloud transcription API (both decided 2026-11-28). The agent groups the detected cuts into scenes using the transcript.
3. Transcription and scene detection produce timestamped source data.
4. The Editing Agent creates the initial structured edit plan (version 1).
5. The Video Worker renders the first preview at proxy quality (960 × 540).
6. You review the storyboard, the transcript, and the preview.
7. You ask for changes through the assistant or by selecting transcript text.
8. The agent proposes operations, explains what changes, and lists the affected scenes.
9. You confirm. A new version is created, and the worker renders a revised preview.
10. You compare versions and ask for more changes.
11. You approve the final version.
12. The final render is generated and saved to the NAS or Google Drive.

![Sequence: an edit request through to a preview](images/video-editing-sequence.png)

The agent proposes, you confirm, and the worker renders. The agent never edits media, and nothing is applied before your confirmation.

## Agent and worker responsibilities

![Architecture: how the editing experience fits the existing system](images/video-editing-architecture.png)

| Component | Responsibility |
|---|---|
| **Video Production Workspace** (`web`) | Shows the preview, storyboard, transcript, assistant, and version history. Handles review and approval. Calls the API only. |
| **API** | The only writer of product records. Stores requests, versions, operations, reviews, and render records. Enqueues render jobs. |
| **Editing Agent** (LangGraph, in the `worker`) | Interprets requests. Reads scene and transcript context. Produces structured edit-plan operations. Tracks execution and approval state. Extends the Rough-Cut Planner. It has no media tools and no write tools. |
| **Video Worker** (`media-worker`) | Executes approved plans only. FFmpeg for cuts, captions, loudness, and previews. HyperFrames for motion graphics and compositions. Remotion only where a template needs React. Reports status and errors through the internal endpoints. |
| **PostgreSQL** | Projects, scenes, transcript segments, plans, versions, operations, reviews, and render metadata. |
| **Redis and BullMQ** | The `media` queue for preview and final render jobs. |
| **NAS** | Original footage (read-only), audio, B-roll, assets, previews, and final renders. |
| **Google Drive** | Optional delivery of the approved final render. |

**Rules**
- Rendering runs in the Video Worker, never in the API process or in the LangGraph process.
- The agent writes structured operations. It never touches media files.
- Original footage is never written. Previous versions and renders are never silently discarded.
- Natural speech and pauses are kept. Silences are flagged and suggested, not all removed.
- Your own B-roll library (the `broll/` folder beside `footage/` on the NAS, read-only for workers) is searched before any stock footage. Each clip gets an AI-written description once, and you can correct the tags in the UI (decided 2026-11-28).
- Final export, publishing, and external uploads need explicit approval.

## Edit versions

An edit-plan version is immutable. A new request creates a new version whose parent is the one you were viewing. Restoring an old version creates a new version that copies it, so history only grows. The comparison view lists the operation differences between two versions first (decided 2026-11-28). Side-by-side playback can be added after that.

![Lifecycle of an edit-plan version](images/video-editing-lifecycle.png)

## Data model

The model adds only what is missing. Runs, approvals, and assets already exist and are reused.

![Editing data model: new tables and reused tables](images/video-editing-data.png)

| Table | Purpose | Key columns |
|---|---|---|
| `video_projects` | One edit project per video | `id`, `workspace_id`, `source_run_id` (the footage run), `script_artifact_id`, `title`, `current_version_id`, `created_at` |
| `video_scenes` | Scenes with source timecodes | `id`, `project_id`, `position`, `source_asset_id`, `source_start_ms`, `source_end_ms`, `summary`, `thumbnail_asset_id` |
| `transcript_segments` | Timestamped speech, linked to a scene | `id`, `project_id`, `scene_id`, `source_asset_id`, `start_ms`, `end_ms`, `text`, `speaker` |
| `edit_requests` | What was asked, and by whom | `id`, `project_id`, `base_version_id`, `text`, `target` (scene or segment ids), `created_by`, `created_at` |
| `edit_plans` | The plan for a project | `id`, `project_id`, `head_version_id` |
| `edit_plan_versions` | Immutable versions | `id`, `plan_id`, `number`, `parent_version_id`, `request_id`, `run_id` (the short run for this change), `plan` (jsonb), `summary`, `status`, `created_at` |
| `edit_plan_operations` | Typed operations in a version | `id`, `version_id`, `position`, `op_type`, `scene_id`, `segment_id`, `params` (jsonb), `request_id` |
| `video_reviews` | Scene review status per version | `id`, `version_id`, `scene_id`, `status` (`unchanged`, `modified`, `pending_review`, `approved`), `note` |
| `video_renders` | Preview and final renders, and their jobs | `id`, `version_id`, `kind` (`preview`, `final`), `status`, `idempotency_key`, `queue_job_id`, `attempts`, `cancel_requested`, `asset_id`, `error`, `duration_ms`, `started_at`, `finished_at` |

**Reused, not duplicated**
- `runs` and `steps` track the workflow. Each confirmed change starts a short run, and the version links to it (decided 2026-11-28). The project links to the original footage run. Budgets, retries, cancel, and approvals then work as they do for any run.
- `approvals` records confirmations and the final approval. A version or render is the thing being approved, in the existing `preview` payload and `requested_action`.
- `assets` holds original footage, B-roll, thumbnails, previews, and finals. Renders point to an asset by id.
- `external_actions` still records Drive uploads, with its idempotency key.
- `video_render_jobs` and `video_approvals` from the first draft are not separate tables. Job tracking lives on `video_renders`, and approvals use `approvals`.

**Operation types** (initial set): `trim`, `remove_segment`, `shorten`, `reorder_scene`, `zoom`, `emphasis`, `highlight`, `insert_broll`, `insert_graphic`, `caption_style`. The owner approved this set on 2026-11-28. A new operation type is added only by the owner, with worker support, a typed `params` schema, and tests. Each has typed `params`, and the worker rejects any operation it does not know.

**Guarantees**
- Source timestamps and media references are stored on every scene, segment, and operation.
- Every operation links to the request that caused it.
- Render jobs are idempotent by `idempotency_key`, and can be cancelled.
- Versions and renders are append-only. Restore creates a new version.

These tables are planned. They need a numbered migration after `007_embeddings.sql`.

## Acceptance criteria

1. You can view a video as storyboard scene cards.
2. You can click transcript text and the preview jumps to the matching timestamp.
3. You can request edits in natural language.
4. The agent turns each request into structured edit-plan operations.
5. The Video Worker executes the confirmed operations and renders a preview.
6. You can review and compare versions.
7. You can restore an earlier version.
8. Original footage and previous renders are preserved.
9. The final output needs your explicit approval.
10. No multitrack, drag-and-drop, or keyframe editor is needed to complete an edit.

## Where this fits in the build

The work is four MVP milestones inside the video part of the build. They run in order, and they depend on parts 4, 5, 7, 8 and 9 of the build guide.

![Milestones and their dependencies](images/video-editing-milestones.png)

See [build/README.md](build/README.md), "Video editing milestones", for scope and dependencies.

## Related

- [adr/0002-ai-first-video-editing.md](adr/0002-ai-first-video-editing.md)
- [pipelines/footage-pipeline.md](pipelines/footage-pipeline.md), [FLOWS.md](FLOWS.md) Flow 4 and Flow 10
- [build/09-video-worker.md](build/09-video-worker.md), [media-specs.md](media-specs.md)
- [data-model.md](data-model.md), [agents.md](agents.md)
