# Part 9: Video render worker

**Status:** in progress (2026-11-29). The render module is built in `media-worker/src/`: eight typed jobs, the `media` queue consumer, one brand template with a title and lower-third overlay, and a pinned image with FFmpeg and Chromium. 55 tests pass against real FFmpeg and a real HyperFrames render, on your Mac and inside the image with no network and a 2 CPU limit (`cd media-worker && npm test`). The render tests also pass as UID 10001 on a read-only filesystem. A real BullMQ job through Redis ran end to end with a fake API (`scripts/queue-smoke.ts`). Steps 1 to 13 are done, with the gaps listed below. Still open:
- **Step 13, the API side:** the worker calls three internal routes that part 2 has not built (see "Contract with part 2"). Until then the worker runs only against a fake API.
- **Step 12, container limits and network:** the per-job timeout, the process-group kill (it reaches Chrome) and the scratch cleanup are done and tested. The CPU and memory limits and the blocked network are Compose settings, and there is no `media-worker` service in `docker-compose.yml` yet. It waits for part 7's mounts. The test image ran under `--network none --cpus 2 --memory 4g`.
- **Step 9, partly:** the caption style, the loudness target, and the accent colour of the lower third come from the template, and editing them changes the output (tested). `fonts`, `intro`, `outro`, the other `colours` and `safeMarginPercent` are validated but unused.
- **Not done:** a run of the chain on real footage, a manual review of that render, and render time on your VM. The chain has run on a generated clip (see "Running the whole chain").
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
├── src/jobs.ts        one handler per job type, `inPath` (which folders a job may read), and the renderer's environment
├── src/exec.ts        runs a program with no shell, kills it at the deadline
├── src/consumer.ts    the `media` queue consumer, pre-flight, publish, the API client
├── src/main.ts        starts the consumer
├── templates/         brand-title-v1.json, and brand-title-v1.overlay/ (its HyperFrames project)
├── test/              55 tests on generated fixtures
├── poc/               step 10's two proofs of concept (sources only)
├── scripts/queue-smoke.ts   one real job through Redis
├── scripts/chain.ts         the whole render chain on one clip (`npm run chain`)
└── Dockerfile         targets: base, build, test, runtime
```

Run the tests: `npm test` runs on a machine whose FFmpeg has the `subtitles` filter, or skips only the caption test. The full run, including captions, is in the image:

```bash
docker build --target test -t media-worker-test . && docker run --rm --cpus 2 --memory 2g media-worker-test
```

## Running the whole chain

`npm run chain` runs probe, cut, captions, title and lower third, loudness, QC and thumbnails on one clip. It goes through the real consumer path (pre-flight, run, publish, scratch cleanup) with a fake API, so it covers everything except the API and the queue. With no options it makes a 10 second test clip and a temporary NAS folder. On real footage:

```bash
npm run chain -- --root /mnt/media --input footage/clip.mp4 --captions footage/clip.srt --segments 12-31,40-52.5 --name "Your Name" --role "Creator"
```

It prints each QC check, the time of each step, and the path of the final file, which stays in `renders/<run>/` with its intermediate files and three thumbnails. It skips captions when the FFmpeg has no `subtitles` filter, and the overlay when there is no browser, and says so. The exit code is 1 when QC fails. In the image, with captions and the overlay and no network:

```bash
docker build --target test -t media-worker-test . && docker run --rm --network none --cpus 2 --memory 4g media-worker-test npx tsx scripts/chain.ts
```

**First result (2026-11-29, generated clip).** An 8.5 second cut of a 10 second 720p clip came out as a 1080p, 25 fps master of 6.2 MB. Every QC check passed: loudness −13.99 LUFS, true peak −10.7 dBTP, duration within 0.02 s of the plan. Frames of the file show the burned-in caption (white with an outline, bottom centre), the title card fading out, and the lower third with the blue accent bar and the template font.

| Step | Mac (M2 Max, no captions) | Image (arm64 Docker VM, 2 CPUs) |
|---|---|---|
| cut | 2.4 s | 5.5 s |
| captions | not run | 5.5 s |
| title and lower third | 9.4 s | 26.0 s |
| loudness | 1.0 s | 1.2 s |
| QC and thumbnails | 1.1 s | 2.5 s |
| **total, for 8.5 s of video** | **13.9 s** | **40.8 s** |

The overlay is more than half of the time. It costs about the same for any video length, because it renders a fixed 5 second clip, so on a long video it matters little. Cut, captions and loudness grow with the length. Measure again on your VM with real footage before you set the job timeouts.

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
| A job's process group is killed on timeout, not just the process | HyperFrames starts Chrome. Killing only the CLI would leave Chrome running. The test counts Chromium processes while the job runs, and after the kill |
| The render job refuses to run without `HYPERFRAMES_BROWSER_PATH` | Without it HyperFrames downloads its own 200 MB Chrome into the job's home folder. A worker with no network must fail with a clear reason instead. The image sets the path to its Chromium |
| The renderer gets a minimal environment: `PATH`, a `HOME` inside scratch, telemetry off, update check off | It never sees `INTERNAL_SERVICE_TOKEN` or any other variable of the worker, and its caches die with the job |
| Overlay text is plain text, 80 characters at most, with no angle brackets or control characters | It goes onto the picture through the template's variables. The check is defence in depth, on top of the renderer setting text content |
| One job at a time | CPU render on 6 to 8 cores (README, "Open items") |
| `-progress` output is turned into a 0 to 1 fraction, sent at most every 2 seconds | Progress is a courtesy. A failed progress call never fails the job |

Presets are the starting values from [../media-specs.md](../media-specs.md) and haven't been tuned on a real render. The master keeps 24 and 25 fps sources and uses 30 fps for everything else. Colour tags are not set explicitly.

## FFmpeg build

The image uses Debian bookworm's `ffmpeg` (5.1.x). Its build has `--enable-gpl`, `--enable-libx264` and `--enable-libass`, and not `--enable-nonfree`. GPL applies if you distribute the binary or a build that links it. Rendering your own videos on your own server doesn't distribute it. Check the licence again if you ever ship the image. Your Mac's Homebrew FFmpeg has no libass, so caption tests skip there.

**Chromium.** The image installs Debian's `chromium` (156, bookworm). Chrome for Testing, which HyperFrames downloads by itself, has no Linux ARM64 build, and Debian's runs on both ARM64 and your x86_64 VM. HyperFrames starts Chrome without its sandbox unless `HYPERFRAMES_CHROME_SANDBOX=1`. That is acceptable here, because Chrome only opens our own template, with text we validated, and no network. It is not acceptable for anything that loads outside content.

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

**Result:** partly done (see status). The template is validated, and font names can't carry a comma or a quote into an ASS style. The loudness target, the caption style and `colours.primary` (the lower third's accent) drive the output, and the tests change each one and measure the difference. The overlay's timing and layout live in `templates/brand-title-v1.overlay/index.html`, so editing that file changes the output with no code change either.

### Step 10: Remotion or HyperFrames

Build a short proof of concept for titles and lower thirds with each tool. Compare the output, the render time, and the license terms. Both engines are allowed (decided 2026-11-28), so record in this document which templates use which, and keep one shared template format and job interface.

Remotion's FAQ describes a free license for individuals and small teams up to three people. Check the current terms before you choose.

**Done when:** a decision is written here, with the reason.

**Result: done (2026-11-29).** The same design was built twice (`media-worker/poc/`): a 5 second, 1080p, 30 fps transparent overlay with a title card and a name bar (lower third) that slides in, each taking its text and accent colour as variables. Both were rendered to ProRes 4444 with alpha and composited over a test pattern with FFmpeg. The frames match: the title is gone by 3.5 s, the name bar is mid-slide at 2 s and fully in at 3.5 s, and the edges are clean.

| | HyperFrames 0.9.86 | Remotion 4.0.547 |
|---|---|---|
| **Licence** | Apache-2.0 (`LICENSE` in the repository, and the npm package). No size limits | Free for an individual, or a for-profit company of up to 3 employees (`LICENSE.md`). A company licence is required above that. The terms change in 5.0, so read them again then |
| **Authoring** | Plain HTML, CSS and GSAP. Variables are declared in the file and passed as `--variables` JSON | React and TypeScript. Props are passed as `--props` JSON |
| **Alpha output** | MOV (ProRes 4444) and WebM | ProRes 4444, and VP8 or VP9 WebM |
| **Render time, 5 s overlay, M2 Max, warm** | 7.5 to 8 s, as MOV or WebM | 4.4 s as ProRes. 120 to 130 s as VP8 with alpha, which is encoder-bound. The first run took 142 s, including its Chrome download and bundling |
| **Render time in the image** (arm64 Docker VM, 2 CPUs, software rendering) | 10 to 85 s, varying between runs. HyperFrames reports a low-memory profile and uses one capture worker | not run |
| **Output size, 5 s ProRes 4444** | 19.8 MB | 19.1 MB |
| **What it fetches** | The starter loads GSAP from a CDN, and the compiler fetches web fonts for the default family. Telemetry and an update check are on by default. It downloads its own Chrome if none is set. Each has a fix, listed below | Downloads a headless Chrome on first render, which must be baked into the image. Not tested without network |
| **Maturity** | Young. 0.9.86 was current when this started and 0.9.106 was out by the time it finished | Mature, with a long release history |

**Decision: HyperFrames renders every template for now.** Remotion is not used.
- **The licence has no ceiling.** Remotion's free tier ends at 3 employees. You are one person today, so it would cost nothing now, but a template engine is a poor place to carry a future licence decision.
- **The variables map straight onto the template.** The overlay reads `title`, `name`, `role` and `accent`, and the job fills them from its parameters and from `colours.primary` in the template JSON. The code never builds a markup string.
- **Plain HTML is easy to review and edit** by hand or by an agent, and a template folder is a handful of small files.
- **Speed doesn't separate them.** Remotion was faster in ProRes on the Mac, by 3 seconds on a 5 second clip. Titles and lower thirds are short, and both finish well inside the job limit.

**What it costs:**
- HyperFrames is young and moves fast. The version is pinned in `package.json` and the lockfile, and the render tests run on every upgrade. Treat an upgrade as a change to test, not a routine bump.
- Remotion's ecosystem is larger, with more ready-made React components. If a future template needs that, the template JSON's `overlay.engine` is where a second engine plugs in. Only `hyperframes` exists today, and the job interface doesn't change.
- Revisit this if a HyperFrames upgrade breaks a template, or if you need something it can't draw.

**Templates by engine:** `brand-title-v1` (title card and lower third): HyperFrames.

**Switches that make HyperFrames safe to run with no network** (all set by the render job or the image):
- Vendor GSAP in `assets/` and declare fonts with `@font-face` to files in `assets/fonts/`, so nothing is fetched. The template does both. DejaVu Sans is free to redistribute (its licence is in the Debian package).
- `HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1` and `HYPERFRAMES_NO_UPDATE_CHECK=1`.
- `HYPERFRAMES_BROWSER_PATH` to the image's Chromium.

I did not send the HyperFrames skill's optional usage note, since it sends data to a third party and you hadn't agreed to it.

### Step 11: Template render

Render the title or lower-third overlay with the chosen tool, then composite it with FFmpeg.

**Done when:** the overlay appears in the final file.

**Result: done.** The `render_template` job copies the template's overlay project into scratch, writes the variables (title, name, role, and the accent from `colours.primary`), renders a ProRes 4444 clip with alpha at a frame rate HyperFrames accepts, and lays it over the video. `startSeconds` says where the overlay begins. The output is as long as the video, whatever the overlay does at the end. The ProRes clip is temporary and is never published.
- **The overlay is there when it should be.** For a 10 s video with `startSeconds: 1`, the frame at 0.5 s matches the plain render, the frame at 2.5 s differs from it, and the frame at 8 s matches it again.
- **Editing the template changes the output.** `colours.primary` set to red instead of blue turns the bar red, measured on a frame.
- **A template with no `overlay` is an error**, not a silent copy of the input.
- **A timeout kills the renderer and Chrome.** The test watches Chromium start, then die.
- **It ran in the image** with `--network none`, as UID 10001 on a read-only filesystem, with 2 CPUs.

### Step 12: Limits and timeouts

Set container CPU and memory limits, a per-job timeout, and a kill on timeout. Clean up scratch afterward.

**Done when:** a job that runs too long is killed, and its scratch is removed.

**Result:** done for the timeout, the kill and the scratch. A one-second limit on a real master render kills FFmpeg, leaves no output file, reports `timeout`, and removes the scratch folder. A four-second limit on a template render kills HyperFrames and its Chrome. CPU and memory limits and the blocked network are Compose settings that wait for the service. The job's `limits.cpus` also sets FFmpeg's thread count.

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
| **queue** `media` | Job data `{ jobId, runId, params, template?, limits? }`. `params` is one of the eight types in `src/schemas.ts`. `render_template` takes `{ input, output, preset, startSeconds?, title, name, role }`, and its result has the template version, the engine and the overlay render time. Enqueue with `attempts` (the footage pipeline says 2 for `render`, 1 for `qc`) and a backoff |

## Verification

- Fixture clips with known durations, a black section, a silent section and no audio, generated by `test/fixtures.ts` with FFmpeg's test sources. Nothing binary is committed.
- QC outputs for the fixtures are asserted in `test/jobs.test.ts`. They are not golden files.
- Template render tests use a real HyperFrames render. They skip on a machine with no browser, and the image has one.
- `scripts/queue-smoke.ts`: one real job through Redis and BullMQ.
- `scripts/chain.ts`: the whole chain on one clip, in the image too. Not done: a manual review of one render of real footage.

## Risks and open questions

- CPU render time on your server. Measured only on this Mac and a limited Docker VM, on a generated 8.5 second clip (14 s and 41 s, see "Running the whole chain"). Run `npm run chain` with real footage on your VM, once you know the hardware. The server specs decide whether this part needs its own machine.
- Font licensing for captions and titles.
- Licences: checked on 2026-11-29 (see step 10). HyperFrames is Apache-2.0. Remotion is not used. Read Remotion's terms again before ever using it, since 5.0 changes them.
- HyperFrames moves fast. Upgrade on purpose, with the tests.
- Render time in the image is wide (10 to 85 s for a 5 second overlay on a limited Docker VM). Measure it on your VM with `npm run chain`, and set the job's `timeoutSeconds` from that.
- FFmpeg build licensing depends on the codecs you enable. Note the build options you use.

## Done when

- Steps 1 to 13 pass, with the gaps in the status.
- A footage clip goes through probe, cut, captions, loudness, QC, and a template render, and the result is an artifact you can review. Each of those jobs works and is tested on its own. They have been chained on a generated clip (`npm run chain`), not yet on real footage. The pipeline that chains them for real needs the API's media routes.

## See also

The AI-first editing experience extends this part with milestones A to D. See [../VIDEO-EDITING-EXPERIENCE.md](../VIDEO-EDITING-EXPERIENCE.md) and "Video editing milestones" in [README.md](README.md).
