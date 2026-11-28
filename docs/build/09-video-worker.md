# Part 9: Video render worker

**Status:** not started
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

## Build steps

### Step 1: FFmpeg image

Build a pinned image with FFmpeg and libass, which subtitle burn-in needs, plus the fonts your templates use. Run as a non-root user.

**Done when:** `ffmpeg -version` and `ffprobe -version` work in the container, and `ffmpeg -filters` lists the `subtitles` filter.

### Step 2: Probe job

`ffprobe` in JSON mode. Extract duration, streams, codecs, resolution, frame rate, and audio layout.

**Done when:** a test clip with known values returns the expected fields.

### Step 3: Proxy job

Make a low-resolution H.264 proxy for review.

**Done when:** the proxy plays, and its duration matches the original within 0.1 seconds.

### Step 4: Cut and concatenate

Take a cut list of source in and out timecodes. Output one file.

**Done when:** the output duration equals the sum of the segments, within one frame.

### Step 5: Burn captions

Burn captions from an SRT or ASS file, styled by the brand template.

**Done when:** a test caption appears at the right time, checked on a frame grab.

### Step 6: Loudness

Two-pass `loudnorm`, with the target set by the brand template. A common YouTube target is around -14 LUFS, but confirm your own target.

**Done when:** the measured integrated loudness is within 0.5 LU of the target.

### Step 7: QC

Check duration, black frames (`blackdetect`), integrated loudness, true peak, resolution, codec, and that audio exists. Return pass or fail for each check.

**Done when:** a deliberately black section fails the black-frame check.

### Step 8: Thumbnails

Extract frames at given timestamps.

**Done when:** image files are produced at the requested timestamps.

### Step 9: Brand templates

Store templates as JSON in `media-worker/templates/`: fonts, colors, intro and outro clips, lower-third style, caption style, and loudness target.

**Done when:** editing a template changes the output, with no code change.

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

### Step 13: Job integration

The render module consumes the `media` queue. It reports progress and results to the API's internal endpoints, and it saves outputs through the storage module (part 7).

**Done when:** a render job from the worker finishes, and its artifact appears in the API.

## Verification

- Fixture clips with known durations, a black section, and known loudness.
- Golden QC outputs for the fixtures.
- A manual review of one full render.

## Risks and open questions

- CPU render time on your server. Measure it in step 4, once you know the hardware. The server specs decide whether this part needs its own machine.
- Font licensing for captions and titles.
- Remotion's and HyperFrames' license terms, which you must check before you rely on them.
- FFmpeg build licensing depends on the codecs you enable. Note the build options you use.

## Done when

- Steps 1 to 13 pass.
- A footage clip goes through probe, cut, captions, loudness, QC, and a template render, and the result is an artifact you can review.

## See also

The AI-first editing experience extends this part with milestones A to D. See [../VIDEO-EDITING-EXPERIENCE.md](../VIDEO-EDITING-EXPERIENCE.md) and "Video editing milestones" in [README.md](README.md).
