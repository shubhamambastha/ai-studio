# Footage pipeline

**Status:** Draft. Implements [FLOWS.md Flow 4](../FLOWS.md) as a graph. This is an MVP feature (build parts 7 to 9).

**To reach Final:** Parts 7 to 9 are built and this pipeline passes its acceptance checks, including QC and the editing loop.
**Workspace:** YouTube
**Pipeline name:** `youtube.footage_to_package`
**Version:** 1

![Footage pipeline](../images/footage-pipeline.png)

![Media job protocol (sequence)](../images/media-job.png)

![Footage → edit package workflow](../images/footage-to-edit-package-workflow.png)

## Purpose

Take footage you've shot for an approved script, produce a reviewed rough cut with your brand template, and deliver it to Drive. A finishing pass in DaVinci Resolve stays manual.

## Input

| Field | Type | Required | Rules |
|---|---|---|---|
| `scriptArtifactId` | UUID | yes | Must be an approved script in the YouTube workspace |
| `footage` | array | yes | 1 to 20 items, each a Drive file ID or a NAS path inside the footage folder |
| `templateId` | string | yes | A brand template from `media-worker/templates/` |
| `deliveryFolderId` | string | yes | Drive folder for the final file |
| `budgetUsd` | decimal | no | Covers model calls only. Media processing has no per-run cost |

## Graph state

| Key | Type | Notes |
|---|---|---|
| `runId`, `workspaceId`, `budgetUsd`, `spentUsd`, `reworkCount`, `cancelRequested` | as before | |
| `assetIds` | UUID array | Filled by intake |
| `probeResults` | object per asset | Duration, streams, resolution, frame rate |
| `transcriptArtifactId` | UUID | Optional. Filled when transcription runs |
| `cutPlanArtifactId` | UUID | Filled by the cut planner |
| `renderJobIds` | string array | The media jobs of the render, in order (see "Media job protocol") |
| `qcReportArtifactId` | UUID | Filled after QC |
| `previewAssetId` | UUID | The rendered file awaiting approval |
| `deliveryExternalActionId` | UUID | The Drive upload, once proposed |

## Nodes

| Node | Type | Reads | Writes | Interrupt | Retry | Failure branch |
|---|---|---|---|---|---|---|
| `start` | setup | input | run fields | no | none | none |
| `validate_and_scan` | media job | footage | `assetIds`, quarantine records | no | 2 | a failing file is quarantined. The run continues with the rest, or fails if none are left |
| `ingest` | media job | `assetIds` | scratch copies, checksums, proxies | no | 3 | fail run after retries |
| `probe` | media job | scratch copies | `probeResults` | no | 2 | fail run |
| `transcribe` | optional action | proxy audio | `transcriptArtifactId` | no | 2 | skip. The cut plan is then built from visual sampling only, and the owner is told |
| `cut_planner` | agent | script, `probeResults`, transcript | `cutPlanArtifactId` | no | 3 | fail step |
| `gate_1_approve_cut` | gate | cut plan, proxy preview | decision, or a rework note | yes | none | after 2 reworks, owner chooses |
| `render` | media jobs, chained | approved cut plan, template | `renderJobIds`, rendered file | no | 2 per job | fail step. A timed-out job is killed with its renderer, and its scratch is removed |
| `qc` | media jobs (`qc`, then `thumbnail`) | rendered file | `qcReportArtifactId` | no | 1 | QC failure does not retry. It goes to gate 2 with the report |
| `gate_2_approve_preview` | gate | rendered file, QC report | decision, or a rework note | yes | none | rework returns to the cut planner or the render, as the owner chooses |
| `deliver` | external action | `previewAssetId`, delivery folder | `deliveryExternalActionId` | yes, if the policy requires it | 3 | fail run after retries. The file stays in renders |
| `persist_final` | deterministic | delivery result | asset and artifact records | no | 3 | fail run |
| `notify` | action | run result | notification record | no | 3 | log and continue |

Every node boundary checks `cancelRequested`. Media jobs check the NAS pre-flight before they start.

## Edges

```mermaid
flowchart TD
  start --> validate_and_scan --> ingest --> probe --> transcribe --> cut_planner --> gate_1_approve_cut
  gate_1_approve_cut -- "approve" --> render
  gate_1_approve_cut -- "reject, rework < 2" --> cut_planner
  gate_1_approve_cut -- "reject, rework = 2" --> choice_1{"owner decides"}
  choice_1 -- "approve latest" --> render
  choice_1 -- "cancel" --> cancelled
  render --> qc --> gate_2_approve_preview
  gate_2_approve_preview -- "approve" --> deliver
  gate_2_approve_preview -- "rework cut" --> cut_planner
  gate_2_approve_preview -- "rework render" --> render
  deliver --> persist_final --> notify --> done
```

## Media job protocol

Each media job is one operation, sent as a message on the `media` queue. The typed source is `media-worker/src/schemas.ts`, and the build notes are in [../build/09-video-worker.md](../build/09-video-worker.md).

```json
{
  "jobId": "5d6e7f80-...",
  "runId": "c2d3e4f5-...",
  "params": {
    "type": "cut_and_concat",
    "input": "footage/2026-11-28_clip-a.mp4",
    "output": "renders/2026-11-29_youtube_c2d3e4f5/cut_v1.mp4",
    "preset": "master",
    "segments": [{ "inSeconds": 12.4, "outSeconds": 31.0 }, { "inSeconds": 40.0, "outSeconds": 52.5 }]
  },
  "template": "brand-title-v1",
  "limits": { "timeoutSeconds": 3600, "cpus": 4, "memoryMb": 6144 }
}
```

- **Paths, not asset IDs.** `input` and `output` are paths relative to the NAS mount. The pipeline looks up an asset ID through the API before it enqueues. Inputs come only from `footage/`, `broll/` and `renders/`, and outputs go only to `renders/`. An existing file is never overwritten with different content, so every re-render gets a new version in its name.
- **No commands.** A job carries values (paths, seconds, text). It never carries a filter string or an argument list.
- **Types:** `probe`, `proxy`, `cut_and_concat`, `burn_captions`, `render_template`, `normalize_loudness`, `qc`, `thumbnail`.
- **Result.** The media worker reports progress, then the result, then or instead a failure, through the internal endpoints. The result lists each output file with its SHA-256 and size. A `qc` job's result is the QC report, which the API stores as the `qc_report` artifact. A failure carries a kind: `timeout`, `preflight` or `error`. Each failed attempt is reported, including ones that will be retried.
- **Time and cleanup.** A job that exceeds its timeout is killed, with any renderer it started, and its scratch folder is removed.

### The render node is a chain

The `render` node runs these jobs in order. Each reads the file the one before it saved in `renders/<run>/`, and the pipeline picks the names.

| Order | Job | Does | Skipped when |
|---|---|---|---|
| 1 | `cut_and_concat` | Cuts the kept segments of the approved cut plan and joins them, in the master preset | Never |
| 2 | `burn_captions` | Burns in the captions with the template's style | The run has no burned-in captions |
| 3 | `render_template` | Adds the title and lower third, starting at `startSeconds` | The template has no overlay |
| 4 | `normalize_loudness` | Sets the loudness to the template's target, and copies the picture unchanged | Never |

The `qc` node then runs `qc` on the result, and `thumbnail` on the caption times, so the owner can check burned-in captions by eye. The picture is re-encoded in steps 1 to 3. If that costs visible quality in a real render, merge the steps into one FFmpeg call.

## Cut plan rules

- Scene hints come from FFmpeg scene detection on CPU. Speech is transcribed by a cloud transcription API.

- Segments come from the transcript where there is one, and from the probe data where there isn't.
- The planner flags silences longer than 1.5 seconds, filler words, and repeated takes (the same sentence twice, keeping the better one). Each flag has a reason.
- The plan never removes the first and last sentence of the script's hook and call to action without saying so.
- Scene hints (optional) only suggest. The owner decides.

## Gate 2 (preview) details

The preview shows the rendered file, the QC report, the template used, and the output's duration against the plan's estimate. The owner can approve, or rework the cut or the render.

## QC checks

These run in the `qc` node. Thresholds are in [media-specs.md](../media-specs.md).

- Duration matches the cut plan within tolerance.
- Resolution, frame rate, and codecs match the preset.
- Integrated loudness and true peak are within target.
- No unintended black frames or long freezes.
- Audio is present for the whole duration.
- Captions, if burned in: the `qc` job reports this check as skipped, because reading text off a frame needs OCR or a person. The `thumbnail` frames at the caption times go to gate 2 for the owner to look at.
- Black frames, frozen frames and silence are flags for gate 2, not failures. Resolution, codec, audio, loudness, true peak and duration are failures.

## Outputs

| Artifact | Kind |
|---|---|
| Transcript | `transcript` |
| Cut plan | `cut_plan` |
| QC report | `qc_report` |
| Final render | an asset in `assets`, with its checksum |
| Delivery record | an `external_actions` row, with the Drive file ID |

## Failure handling

| Situation | Behaviour |
|---|---|
| A file fails the malware scan | Quarantined with the reason. Owner is told |
| NAS unreachable | Pre-flight fails the job before it starts. Run is marked failed with reason `storage` |
| Render runs out of time | Killed, scratch removed, step fails |
| Transcription unavailable | Skipped. The owner is told the plan is visual-only |
| QC fails | Shown at gate 2. Owner decides |
| Drive upload fails | Retried with the same idempotency key. If it still fails, the file stays in renders and the owner is told |

## Acceptance checks

1. Happy path with two clips: plan approved, render passes QC, preview approved, file delivered once.
2. An EICAR test file is quarantined and the run continues with the other clip.
3. A render that exceeds its timeout is killed, and scratch is removed.
4. Rework at gate 1 reaches the cut planner with the note.
5. A QC failure reaches gate 2 with the report, and the owner can rework the render.
6. Drive upload retried with the same key does not create a second file.
7. NAS unplugged before the render: the run fails fast with reason `storage`.
8. Transcription disabled: the plan is still produced, and the owner is told.

## Notes for the build

- Keep media processing in `media-worker`. The worker only sends jobs and records results.
- Titles and lower thirds are rendered by HyperFrames, then composited by FFmpeg. Remotion is not used (decided 2026-11-29, see part 9, step 10).
- The owner's finishing work in DaVinci Resolve is not part of this pipeline. The delivered file is the starting point for it.

## Editing loop (proposed)

After the first preview, you can refine the edit through the storyboard, transcript, and assistant, without changing the gates above. See [../VIDEO-EDITING-EXPERIENCE.md](../VIDEO-EDITING-EXPERIENCE.md) and [../adr/0002-ai-first-video-editing.md](../adr/0002-ai-first-video-editing.md).
