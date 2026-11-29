# Media specifications

**Status:** Draft. These are starting values. Tune them on your first real render, and record the changes here. The loudness target, bitrates, and CRF values must come from your own tests, not from this page.

**To reach Final:** Your first real render and tests confirm or replace the loudness target, bitrates, and CRF values, and the changes are recorded here.

![Media presets and QC](images/media-presets.png)

## Presets

### Master (final render for YouTube)

| Setting | Value |
|---|---|
| Container | MP4, with the `faststart` flag so it starts playing before it's fully downloaded |
| Resolution | 1920 × 1080 (16:9) |
| Frame rate | 30 fps, or the source's frame rate if it's 24 or 25 fps and you want to keep it |
| Video codec | H.264, High profile, `yuv420p` pixel format |
| Quality | Constant rate factor 18 to 20 for the first render. Adjust to your taste |
| Audio | AAC, 48 kHz, stereo, 192 kbps |
| Colour | Rec. 709, with the source's colour tags kept |

### Proxy (for review in the dashboard and for editing)

Editing previews use this preset too (decided 2026-11-28), so they render fast on a CPU-only server. Only the final render uses the Master preset.

| Setting | Value |
|---|---|
| Container | MP4 |
| Resolution | 960 × 540 |
| Frame rate | Source frame rate |
| Video codec | H.264, Main profile |
| Quality | Constant rate factor 26 to 28 |
| Audio | AAC, 48 kHz, stereo, 128 kbps |

### Instagram variants (Later)

| Format | Size | Use |
|---|---|---|
| Portrait | 1080 × 1350 (4:5) | Feed posts |
| Vertical | 1080 × 1920 (9:16) | Reels and stories |
| Square | 1080 × 1080 (1:1) | Feed posts |

Keep text and faces out of the outer 10 percent of the frame, because the app's interface covers it.

### Thumbnail

| Setting | Value |
|---|---|
| Size | 1280 × 720 |
| Format | JPEG or PNG |
| File size | Under 2 MB |

These follow the platform's published guidance. Check it before you rely on it, since it changes.

## Loudness

| Setting | Starting value | Notes |
|---|---|---|
| Integrated loudness target | −14 LUFS | A common target for YouTube playback. Set your own in the brand template |
| Tolerance | ±1 LU | The QC check fails outside this range |
| True peak limit | −1.0 dBTP | Prevents clipping after encoding |
| Measurement | Two-pass `loudnorm` | First pass measures, second pass applies |

## QC thresholds

These are the checks the `qc` node runs. Each one returns a pass or a flag with the measured value.

| Check | Threshold | Action when failed |
|---|---|---|
| Duration vs. plan | Within 0.1 s of the sum of kept segments, plus or minus one frame per cut | Fail. Shown at gate 2 |
| Resolution and frame rate | Exactly the preset | Fail |
| Codec and pixel format | Exactly the preset | Fail |
| Audio present | Audio stream exists for the full duration | Fail |
| Integrated loudness | Within the tolerance above | Fail, and offer a re-normalise |
| True peak | At or below −1.0 dBTP | Fail, and offer a re-normalise |
| Black frames | A run of 0.5 s or more with near-black luma, not part of a planned fade | Flag for review |
| Frozen frames | A run of 2 s or more with no change | Flag for review |
| Silence | 1.5 s or more of silence, not planned | Flag for review |
| Captions | Sampled frames show the caption text at the planned times | Flag for review |

"Flag for review" means the render continues to gate 2 with the flag shown. "Fail" means the render is blocked until it's fixed.

## Captions

- **Files:** SRT, delivered with the master, for uploading to YouTube.
- **Burn-in:** ASS styling from the brand template, when captions are part of the picture. Use a font that's in the render image.
- **Timing:** each caption line lasts between 1 and 6 seconds. Keep lines to 42 characters or fewer, two lines at most.

## Cut plan rules

- Segments are in playback order and never overlap.
- Every segment has a reason, which the owner sees.
- Transitions are simple cuts unless the template defines a transition.
- Keep a visible one-second pause before and after the hook, so the edit has room to breathe. Adjust per template.

## Folder and file names

Every render belongs to a run. Use this layout:

```
renders/
  2026-11-28_<workspace>_<run-short-id>/
    2026-11-28_<project-slug>_master_v1.mp4
    2026-11-28_<project-slug>_proxy_v1.mp4
    2026-11-28_<project-slug>_captions_v1.srt
    2026-11-28_<project-slug>_thumb_v1.jpg
    render.json
```

`render.json` is a sidecar with the preset, the template ID and version, the cut plan artifact ID, the QC report, the checksums, and the run ID. Versions increase with each re-render. Earlier versions are kept.

## Templates

A brand template is a JSON file in `media-worker/templates/`:

| Field | Purpose |
|---|---|
| `id`, `version` | Identifies the template. Bump the version on every change |
| `fonts` | Names and files used for titles and captions |
| `colours` | Brand colours, as hex |
| `intro` and `outro` | Clip files, with their durations |
| `overlay` | The title and lower-third overlay: its engine (`hyperframes`), the project folder in `media-worker/templates/`, and its length. Timing and layout are in that project's HTML |
| `captionStyle` | ASS style for burn-in |
| `loudnessTargetLufs` | Overrides the default if the brand needs it |
| `safeMarginPercent` | Default 10 |

Changing a template doesn't change renders already made. Those keep the version they were made with.

## Retention

| Files | Kept for |
|---|---|
| Scratch | 24 hours after the job finishes |
| Staging downloads | 7 days if unclaimed |
| Proxies | Until the run is deleted, which needs approval |
| Preview renders (editing versions) | 30 days. The edit plan is kept, so an expired preview can be rendered again |
| Final renders | Indefinitely, until you delete them |
| Footage | Indefinitely, until an approved deletion |
