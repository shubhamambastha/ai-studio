# Part 9: Video render worker

**Status:** in progress (2026-11-29). The render module is built in `media-worker/src/`: seven typed jobs, the `media` queue consumer, one brand template, and a pinned FFmpeg image. 47 tests pass against real FFmpeg, locally and inside the image with a 2 CPU, 2 GB limit (`cd media-worker && npm test`). A real BullMQ job through Redis also ran end to end with a fake API (`scripts/queue-smoke.ts`). Steps 1 to 9, 12 and 13 are done, with the gaps listed below. Still open:
- **Steps 10 and 11 (Remotion or HyperFrames, template render):** not started. Step 10 needs a license check and a comparison you should be part of, and step 11 follows from it. No `render_template` job exists yet.
- **Step 13, the API side:** the worker calls three internal routes that part 2 has not built (see "Contract with part 2"). Until then the worker runs only against a fake API.
- **Step 12, container limits and no network:** the per-job timeout, the kill and the scratch cleanup are done and tested. The CPU and memory limits and the blocked network are Compose settings, and there is no `media-worker` service in `docker-compose.yml` yet. It waits for part 7's mounts. The test image ran under `--cpus 2 --memory 2g`.
- **Step 9, partly:** the caption style and the loudness target come from the template, and editing them changes the output (tested). `fonts`, `colours`, `intro`, `outro`, `lowerThird` and `safeMarginPercent` are validated but unused until step 11.
- **Parts 7 and 8 are not started.** Inputs are read from `footage/`, `broll/` and `renders/` under `NAS_MOUNT_PATH`, and outputs are saved into `renders/` by a small `publish` function in `consumer.ts`. Part 7's storage module replaces it.

**Location:** the render module in `media-worker/`
**Features:** YT-06 (rough-cut plan), YT-07 (brand render with QC), IG-03 (crop variants, later)

![Media job protocol (sequence)](../images/media-job.png)

## Purpose

Run FFmpeg and template renders as isolated jobs: probe, proxy, cut, captions, loudness, QC, and thumbnails. It uses only approved templates and validated parameters. No free-form commands.

## Scope

**In:** job types, FFmpeg image, brand templates, the Remotion or HyperFrames proof of concept, QC checks, resource limits, job integration.
**Out:** the cut plan itself, which the LangGraph pipeline creates (FLOWS Flow 4). Storage and intake (parts 7 and 8).

## Depends on

- Part 4: the worker queues render jobs.
- Part 7: footage (read-only) and renders folders.

## Design rules

- **Typed jobs:** `probe`, `proxy`, `cut_and_concat`, `burn_captions`, `normalize_loudness`, `qc`, `thumbnail`, `render_template`.
- **Validated parameters:** each job type has a JSON Schema. Code builds the FFmpeg command from a fixed template. You never supply filter strings or command lines.
- **Isolation:** each job gets its own scratch directory. Footage is mounted read-only. The container runs as a non-root user with no Docker socket. CPU, memory, and time limits are set.
- **Network:** rendering needs no outbound network. Block it by default.

## What is built

```
media-worker/
├── src/schemas.ts     job parameters (zod), the job message, the template format
├── src/ffmpeg.ts      pure functions: parameters in, FFmpeg arguments out. Parsers for probe, loudnorm and the detectors
├── src/jobs.ts        one handler per job type, and `inPath` (which folders a job may read)
├── src/exec.ts        runs a program with no shell, kills it at the deadline
├── src/consumer.ts    the `media` queue consumer, pre-flight, publish, the API client
├── src/main.ts        starts the consumer
├── templates/         brand-title-v1.json
├── test/              47 tests on generated fixtures
├── scripts/queue-smoke.ts   one real job through Redis
└── Dockerfile         targets: base, build, test, runtime
```

Run the tests: `npm test` runs on a machine whose FFmpeg has the `subtitles` filter, or skips only the caption test. The full run, including captions, is in the image:

```bash
docker build --target test -t media-worker-test . && docker run --rm --cpus 2 --memory 2g media-worker-test
```

## Decisions made while building

| Decision | Why |
|---|---|
| Jobs carry paths relative to the NAS mount (`footage/a.mp4`), not asset IDs | The storage module and the `assets` table (part 7) don't exist yet. The pipeline resolves an asset ID to a path when it enqueues. The footage pipeline's protocol shows `assetIds`, and that doc needs the same change when part 7 lands |
| One job type per FFmpeg operation, and the pipeline chains them | The pipeline's single `render` node becomes cut, then captions, then loudness, then QC. Each result is an output the owner can inspect, and a retry repeats one step. Intermediate files go under `renders/<run>/` and the pipeline decides their names |
| Inputs only from `footage/`, `broll/` and `renders/`. Outputs only to `renders/` | A symlink out of a folder is refused. The output extension is checked in the schema |
| An existing file is never overwritten with different content | Versions are kept (media-specs.md). The same bytes are accepted, so a retry after a lost reply still succeeds |
| QC black frames, frozen frames and silence are `flag`, not `fail` | media-specs.md says "flag for review". The step's "fails the black-frame check" is read as "the check does not pass". Resolution, codec, audio, loudness, true peak and duration are `fail` |
| The captions QC check always reports `skipped` | Reading text off a frame needs OCR or a person. The job tells you to review the thumbnail frames at the caption times |
| Frame rate is the stream's nominal rate (`r_frame_rate`) | `avg_frame_rate` read 24.86 on a 25 fps file, because audio padding makes the stream a few milliseconds longer than its frames |
| Scratch is removed after success and after a timeout, and kept after any other failure | The 24-hour retention sweep in part 7 removes the kept ones. A retry of the same job removes its own leftovers first |
| One job at a time | CPU render on 6 to 8 cores (README, "Open items") |
| `-progress` output is turned into a 0 to 1 fraction, sent at most every 2 seconds | Progress is a courtesy. A failed progress call never fails the job |

Presets are the starting values from [../media-specs.md](../media-specs.md) and haven't been tuned on a real render. The master keeps 24 and 25 fps sources and uses 30 fps for everything else. Colour tags are not set explicitly.

## FFmpeg build

The image uses Debian bookworm's `ffmpeg` (5.1.x). Its build has `--enable-gpl`, `--enable-libx264` and `--enable-libass`, and not `--enable-nonfree`. GPL applies if you distribute the binary or a build that links it. Rendering your own videos on your own server doesn't distribute it. Check the licence again if you ever ship the image. Your Mac's Homebrew FFmpeg has no libass, so caption tests skip there.

## Build steps

### Step 1: FFmpeg image

Build a pinned image with FFmpeg and libass, which subtitle burn-in needs, plus the fonts your templates use. Run as a non-root user.

**Done when:** `ffmpeg -version` and `ffprobe -version` work in the container, and `ffmpeg -filters` lists the `subtitles` filter.

**Result:** done. The Dockerfile runs those three checks at build time, so an image without `subtitles` doesn't build. It runs as UID 10001, and `/app` is not writable.

### Step 2: Probe job

`ffprobe` in JSON mode. Extract duration, streams, codecs, resolution, frame rate, and audio layout.

**Done when:** a test clip with known values returns the expected fields.

**Result:** done. A generated 10 s, 1280×720, 25 fps clip returns h264, yuv420p, aac, 48 kHz, stereo. A clip with no audio returns `audio: null`.

### Step 3: Proxy job

Make a low-resolution H.264 proxy for review.

**Done when:** the proxy plays, and its duration matches the original within 0.1 seconds.

**Result:** done. 960×540, H.264 Main, AAC 48 kHz, and the duration is within 0.1 s.

### Step 4: Cut and concatenate

Take a cut list of source in and out timecodes. Output one file.

**Done when:** the output duration equals the sum of the segments, within one frame.

**Result:** done. Three segments of 6.5 s in total come out within one frame. Segments past the end of the source are refused. A source with no audio is cut too. The cut list goes to FFmpeg as a filtergraph file, so 300 segments don't hit the argument limit. CPU render time is not measured yet (see risks).

### Step 5: Burn captions

Burn captions from an SRT or ASS file, styled by the brand template.

**Done when:** a test caption appears at the right time, checked on a frame grab.

**Result:** done, in the image only. A frame at 2 s has white caption pixels in the bottom quarter, and a frame at 4 s doesn't. An `.srt` takes its style from the template. An `.ass` file keeps its own. The caption file is copied into scratch under a fixed name, so no path is ever escaped inside a filter.

### Step 6: Loudness

Two-pass `loudnorm`, with the target set by the brand template. A common YouTube target is around -14 LUFS, but confirm your own target.

**Done when:** the measured integrated loudness is within 0.5 LU of the target.

**Result:** done. A quiet tone at about −30 LUFS lands within 0.5 LU of −14, and of −20 when the template says so. The job measures its own output and returns it. True peak stays at or below −1 dBTP.

### Step 7: QC

Check duration, black frames (`blackdetect`), integrated loudness, true peak, resolution, codec, and that audio exists. Return pass or fail for each check.

**Done when:** a deliberately black section fails the black-frame check.

**Result:** done, as a flag (see decisions). A black section from 3 s to 6 s is reported as `3s for 3s`. Unplanned silence is flagged. A file with no audio fails. A cut, normalised master passes every check. Black, frozen and silent runs are found in one decode.

### Step 8: Thumbnails

Extract frames at given timestamps.

**Done when:** image files are produced at the requested timestamps.

**Result:** done. 1280×720 JPEGs, under 2 MB, each from its own timestamp. A timestamp past the end is refused.

### Step 9: Brand templates

Store templates as JSON in `media-worker/templates/`: fonts, colors, intro and outro clips, lower-third style, caption style, and loudness target.

**Done when:** editing a template changes the output, with no code change.

**Result:** partly done (see status). The template is validated, and font names can't carry a comma or a quote into an ASS style.

### Step 10: Remotion or HyperFrames

Build a short proof of concept for titles and lower thirds with each tool. Compare the output, the render time, and the license terms. Both engines are allowed (decided 2026-11-28), so record in this document which templates use which, and keep one shared template format and job interface.

Remotion's FAQ describes a free license for individuals and small teams up to three people. Check the current terms before you choose.

**Done when:** a decision is written here, with the reason.

### Step 11: Template render

Render the title or lower-third overlay with the chosen tool, then composite it with FFmpeg.

**Done when:** the overlay appears in the final file.

### Step 12: Limits and timeouts

Set container CPU and memory limits, a per-job timeout, and a kill on timeout. Clean up scratch afterward.

**Done when:** a job that runs too long is killed, and its scratch is removed.

**Result:** done for the timeout, the kill and the scratch. A one-second limit on a real master render kills FFmpeg, leaves no output file, reports `timeout`, and removes the scratch folder. CPU and memory limits and the blocked network are Compose settings that wait for the service. The job's `limits.cpus` also sets FFmpeg's thread count.

### Step 13: Job integration

The render module consumes the `media` queue. It reports progress and results to the API's internal endpoints, and it saves outputs through the storage module (part 7).

**Done when:** a render job from the worker finishes, and its artifact appears in the API.

**Result:** the worker side is done. A job on the `media` queue runs, saves its files into `renders/` with a SHA-256, and reports the result. Pre-flight fails at once when `renders/` is missing or free space is under `MIN_FREE_DISK_PERCENT`. A malformed job is not retried. Whether the artifact appears in the API waits for part 2.

## Contract with part 2

The worker calls these. `media-worker/src/consumer.ts` (`MediaApi`) is the typed source. None of them exist in the API yet. All take `X-Internal-Token`.

| Endpoint | Body |
|---|---|
| `POST /internal/media-jobs/:jobId/progress` | `{ fraction }`, 0 to 1 |
| `POST /internal/media-jobs/:jobId/result` | `{ runId, result, outputs: [{ path, sha256, bytes }] }`. `result` depends on the job type. A QC job returns `{ status, checks, probe }`. `path` is relative to the NAS mount. Idempotent: the same job can report twice |
| `POST /internal/media-jobs/:jobId/failure` | `{ runId, kind: 'timeout' \| 'preflight' \| 'error', message }`. Reported on every failed attempt, including ones that will be retried |
| **queue** `media` | Job data `{ jobId, runId, params, template?, limits? }`. `params` is one of the seven types in `src/schemas.ts`. Enqueue with `attempts` (the footage pipeline says 2 for `render`, 1 for `qc`) and a backoff |

## Verification

- Fixture clips with known durations, a black section, a silent section and no audio, generated by `test/fixtures.ts` with FFmpeg's test sources. Nothing binary is committed.
- QC outputs for the fixtures are asserted in `test/jobs.test.ts`. They are not golden files.
- `scripts/queue-smoke.ts`: one real job through Redis and BullMQ.
- **Not done:** a manual review of one full render with real footage.

## Risks and open questions

- CPU render time on your server. Not measured: the test clips are 10 seconds long. Measure it with real footage, once you know the hardware. The server specs decide whether this part needs its own machine.
- Font licensing for captions and titles.
- Remotion's and HyperFrames' license terms, which you must check before you rely on them.
- FFmpeg build licensing depends on the codecs you enable. Note the build options you use.

## Done when

- Steps 1 to 13 pass. Steps 1 to 9, 12 and 13 do, with the gaps in the status. Steps 10 and 11 are open.
- A footage clip goes through probe, cut, captions, loudness, QC, and a template render, and the result is an artifact you can review.

## See also

The AI-first editing experience extends this part with milestones A to D. See [../VIDEO-EDITING-EXPERIENCE.md](../VIDEO-EDITING-EXPERIENCE.md) and "Video editing milestones" in [README.md](README.md).
