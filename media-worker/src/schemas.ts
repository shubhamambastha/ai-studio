import { z } from 'zod';

/**
 * Every job type has a schema here. Code builds the FFmpeg command from a fixed template (ffmpeg.ts),
 * so a job can carry numbers, names and paths, but never a filter string or a command line.
 */

/** A path under the NAS mount, written relative to it: `footage/a.mp4`. No `..`, no absolute paths. */
const relPath = z
  .string()
  .min(1)
  .max(300)
  .regex(/^[\w][\w .@+()-]*(\/[\w][\w .@+()-]*)*$/, 'a relative path with plain characters')
  .refine((p) => !p.split('/').includes('..'), 'no ..');

/** Outputs go to `renders/` and nowhere else. Footage is never written. */
const outMp4 = relPath.regex(/^renders\/.+\.mp4$/i, 'a renders/ path ending in .mp4');
const outPrefix = relPath.regex(/^renders\//, 'a renders/ path');

const seconds = z.number().finite().min(0).max(86_400);

export const PRESETS = ['master', 'proxy'] as const;
export const preset = z.enum(PRESETS);

const probe = z.object({ type: z.literal('probe'), input: relPath });

const proxy = z.object({ type: z.literal('proxy'), input: relPath, output: outMp4 });

export const segment = z
  .object({ inSeconds: seconds, outSeconds: seconds })
  .refine((s) => s.outSeconds > s.inSeconds, 'outSeconds must be greater than inSeconds');

const cutAndConcat = z.object({
  type: z.literal('cut_and_concat'),
  input: relPath,
  output: outMp4,
  preset,
  // Kept segments only, in playback order, never overlapping (media-specs.md, "Cut plan rules").
  segments: z
    .array(segment)
    .min(1)
    .max(300)
    .refine((a) => a.every((s, i) => i === 0 || s.inSeconds >= a[i - 1].outSeconds), 'segments overlap or are out of order'),
});

const burnCaptions = z.object({
  type: z.literal('burn_captions'),
  input: relPath,
  captions: relPath.regex(/\.(srt|ass)$/i, 'an .srt or .ass file'),
  output: outMp4,
  preset,
});

const normalizeLoudness = z.object({
  type: z.literal('normalize_loudness'),
  input: relPath,
  output: outMp4,
  // Overrides the template's target. Leave unset to use the template.
  targetLufs: z.number().min(-40).max(-5).optional(),
});

const qc = z.object({
  type: z.literal('qc'),
  input: relPath,
  preset,
  /** Sum of the kept segments. Without it the duration check is skipped. */
  expectedDurationSeconds: seconds.optional(),
  /** Number of cuts, because each one may add or drop a frame. */
  cuts: z.number().int().min(0).max(300).default(0),
  /** Set when captions were burned in. The check reports "skipped" either way (see jobs.ts). */
  captionsBurned: z.boolean().default(false),
  targetLufs: z.number().min(-40).max(-5).optional(),
});

/** Text that goes onto the picture. No control characters or angle brackets, and short enough to fit the design. */
const overlayText = z.string().min(1).max(80).regex(/^[^\u0000-\u001f<>]+$/, 'plain text');

const renderTemplate = z.object({
  type: z.literal('render_template'),
  input: relPath,
  output: outMp4,
  preset,
  /** Seconds into the video where the title and lower third begin. */
  startSeconds: seconds.default(0),
  title: overlayText,
  name: overlayText,
  role: overlayText,
});

const thumbnail = z.object({
  type: z.literal('thumbnail'),
  input: relPath,
  /** The files are `<outputPrefix>_1.jpg`, `<outputPrefix>_2.jpg`, and so on. */
  outputPrefix: outPrefix,
  timestamps: z.array(seconds).min(1).max(20),
});

export const jobParams = z.discriminatedUnion('type', [probe, proxy, cutAndConcat, burnCaptions, normalizeLoudness, qc, renderTemplate, thumbnail]);
export type JobParams = z.infer<typeof jobParams>;
export type JobType = JobParams['type'];

/** A Drive ID: letters, digits, `-` and `_`. It goes into a Drive query, so nothing else gets through. */
const driveId = z.string().regex(/^[\w-]{10,100}$/, 'a Drive ID');

/** Part 8. These run on the same queue but never touch FFmpeg: the Drive module in `drive/` handles them. */
export const driveParams = z.discriminatedUnion('type', [
  z.object({ type: z.literal('drive_list'), folderId: driveId }),
  z.object({ type: z.literal('drive_intake'), fileId: driveId }),
  z.object({ type: z.literal('drive_deliver'), input: relPath.regex(/^renders\//, 'a renders/ path'), deliveryFolderId: driveId }),
]);
export type DriveParams = z.infer<typeof driveParams>;
export const isDriveParams = (p: { type: string }): p is DriveParams => p.type.startsWith('drive_');

/** Hard ceilings. A job can ask for less, never more. */
export const limits = z.object({
  timeoutSeconds: z.number().int().min(1).max(14_400).default(3600),
  cpus: z.number().int().min(1).max(16).default(4),
  memoryMb: z.number().int().min(256).max(65_536).default(6144), // enforced by the container, see docs
});
export type Limits = z.infer<typeof limits>;

/** A message on the `media` queue (docs/pipelines/footage-pipeline.md, "Media job protocol"). */
export const mediaJob = z.object({
  jobId: z.string().regex(/^[\w-]{1,64}$/), // becomes a folder name, so plain characters only
  runId: z.string().min(1).max(64),
  params: z.discriminatedUnion('type', [...jobParams.options, ...driveParams.options]),
  template: z.string().regex(/^[\w-]{1,64}$/).default('brand-title-v1'),
  limits: limits.default(() => limits.parse({})),
});
export type MediaJob = z.infer<typeof mediaJob>;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const fontName = z.string().regex(/^[\w .-]{1,60}$/); // goes into an ASS style, so no commas or quotes

/** A brand template (docs/media-specs.md, "Templates"). Editing the JSON changes the output, no code change. */
export const template = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  version: z.number().int().min(1),
  fonts: z.array(z.object({ name: fontName, file: z.string().optional() })).default([]),
  colours: z.record(z.string(), hex).default({}),
  intro: z.object({ file: relPath, durationSeconds: seconds }).optional(),
  outro: z.object({ file: relPath, durationSeconds: seconds }).optional(),
  /** The title and lower-third overlay: a HyperFrames project in `templates/<project>/`. Its timing is in its HTML. */
  overlay: z.object({ engine: z.literal('hyperframes'), project: z.string().regex(/^[\w.-]{1,64}$/), durationSeconds: seconds }).optional(),
  captionStyle: z.object({
    fontName,
    fontSize: z.number().int().min(8).max(120),
    primaryColour: hex,
    outlineColour: hex,
    outline: z.number().min(0).max(8),
    marginV: z.number().int().min(0).max(400),
    alignment: z.number().int().min(1).max(9), // ASS numpad layout: 2 is bottom centre
  }),
  loudnessTargetLufs: z.number().min(-40).max(-5).default(-14),
  safeMarginPercent: z.number().min(0).max(30).default(10),
});
export type Template = z.infer<typeof template>;
