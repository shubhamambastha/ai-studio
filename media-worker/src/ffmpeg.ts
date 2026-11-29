import type { Template } from './schemas.js';

/**
 * Pure functions: parameters in, argument arrays and parsed results out. No process is started here, so
 * the whole command surface can be unit-tested and read in one place. Presets follow docs/media-specs.md.
 */

type Preset = 'master' | 'proxy';
type Segment = { inSeconds: number; outSeconds: number };

const PRESET = {
  master: { w: 1920, h: 1080, profile: 'high', crf: 19, abr: '192k', x264: 'medium' },
  proxy: { w: 960, h: 540, profile: 'main', crf: 27, abr: '128k', x264: 'veryfast' },
} as const;

export const presetSize = (p: Preset) => ({ width: PRESET[p].w, height: PRESET[p].h });

/** Fit inside the frame and pad the rest. Never stretches. */
const fit = (p: Preset) => {
  const { w, h } = PRESET[p];
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
};

/** Master keeps 24 and 25 fps sources and uses 30 for everything else. Proxy keeps the source rate. */
export const targetFps = (p: Preset, sourceFps: number) =>
  p === 'proxy' ? null : [24, 25].includes(Math.round(sourceFps)) && Math.abs(sourceFps - Math.round(sourceFps)) < 0.01 ? Math.round(sourceFps) : 30;

const encode = (p: Preset, threads: number, audio = true) => {
  const c = PRESET[p];
  return [
    '-c:v', 'libx264', '-profile:v', c.profile, '-pix_fmt', 'yuv420p', '-crf', String(c.crf), '-preset', c.x264,
    ...(audio ? ['-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', c.abr] : ['-an']),
    '-movflags', '+faststart', '-threads', String(threads),
  ];
};

/** Every FFmpeg call starts with this: no prompts, errors only, machine-readable progress on stdout. */
const base = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1'];
// Detectors print to stderr at the `info` level, so those calls ask for it.
const info = ['-hide_banner', '-nostdin', '-loglevel', 'info', '-nostats'];

// ---------- probe ----------

export const probeArgs = (file: string) => ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file];

export interface ProbeResult {
  durationSeconds: number;
  format: string;
  video: { codec: string; profile?: string; width: number; height: number; fps: number; pixFmt: string; durationSeconds: number } | null;
  audio: { codec: string; channels: number; sampleRate: number; channelLayout?: string; durationSeconds: number } | null;
}

const ratio = (s?: string) => {
  const [n, d] = (s ?? '0/1').split('/').map(Number);
  return d ? n / d : 0;
};

export function parseProbe(json: string): ProbeResult {
  // ffprobe's JSON is loose: every value is a string or number, and some keys are missing.
  const j = JSON.parse(json) as { format?: { duration?: string; format_name?: string }; streams?: Record<string, any>[] };
  const streams = j.streams ?? [];
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const a = streams.find((s) => s.codec_type === 'audio');
  const dur = Number(j.format?.duration);
  if (!Number.isFinite(dur)) throw new Error('probe: file has no readable duration');
  const sd = (s: Record<string, any>) => (Number.isFinite(Number(s.duration)) ? Number(s.duration) : dur);
  return {
    durationSeconds: dur,
    format: String(j.format?.format_name ?? ''),
    video: v ? {
      codec: String(v.codec_name), profile: v.profile ? String(v.profile) : undefined, width: Number(v.width), height: Number(v.height),
      // The nominal rate. `avg_frame_rate` is frames over stream length, so a few ms of audio padding makes 25 fps read as 24.86.
      fps: ratio(String(v.r_frame_rate)) || ratio(String(v.avg_frame_rate)), pixFmt: String(v.pix_fmt), durationSeconds: sd(v),
    } : null,
    audio: a ? {
      codec: String(a.codec_name), channels: Number(a.channels), sampleRate: Number(a.sample_rate),
      channelLayout: a.channel_layout ? String(a.channel_layout) : undefined, durationSeconds: sd(a),
    } : null,
  };
}

// ---------- proxy ----------

export const proxyArgs = (input: string, output: string, threads: number, hasAudio: boolean) => [
  ...base, '-y', '-i', input, '-vf', fit('proxy'), ...encode('proxy', threads, hasAudio), output,
];

// ---------- cut and concatenate ----------

const n = (x: number) => x.toFixed(6); // never exponent notation in a filter string

/** One filtergraph: trim each segment, reset its timestamps, scale it, and join. Written to a file, not argv. */
export function cutGraph(segs: Segment[], p: Preset, fps: number | null, hasAudio: boolean): string {
  const v = segs.map((s, i) => `[0:v]trim=start=${n(s.inSeconds)}:end=${n(s.outSeconds)},setpts=PTS-STARTPTS,${fit(p)}${fps ? `,fps=${fps}` : ''}[v${i}]`);
  const a = hasAudio
    ? segs.map((s, i) => `[0:a]atrim=start=${n(s.inSeconds)}:end=${n(s.outSeconds)},asetpts=PTS-STARTPTS,aresample=48000[a${i}]`)
    : [];
  const pairs = segs.map((_, i) => `[v${i}]${hasAudio ? `[a${i}]` : ''}`).join('');
  return [...v, ...a, `${pairs}concat=n=${segs.length}:v=1:a=${hasAudio ? 1 : 0}[v]${hasAudio ? '[a]' : ''}`].join(';\n');
}

export const cutArgs = (input: string, graphFile: string, output: string, p: Preset, threads: number, hasAudio: boolean) => [
  ...base, '-y', '-i', input, '-filter_complex_script', graphFile,
  '-map', '[v]', ...(hasAudio ? ['-map', '[a]'] : []), ...encode(p, threads, hasAudio), output,
];

// ---------- captions ----------

/** `#RRGGBB` to the ASS colour `&H00BBGGRR`. */
const ass = (hex: string) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`;

export function captionStyle(t: Template['captionStyle']): string {
  return [
    `FontName=${t.fontName}`, `FontSize=${t.fontSize}`, `PrimaryColour=${ass(t.primaryColour)}`,
    `OutlineColour=${ass(t.outlineColour)}`, `Outline=${t.outline}`, `MarginV=${t.marginV}`, `Alignment=${t.alignment}`,
  ].join(',');
}

/**
 * The caption file is copied into the job's scratch folder under a fixed name and FFmpeg runs there, so the
 * filter never has to escape a path. Style values were validated by the template schema (no commas, no quotes).
 */
export const captionsArgs = (input: string, captionFile: string, style: Template['captionStyle'] | null, output: string, p: Preset, threads: number, hasAudio: boolean) => [
  ...base, '-y', '-i', input,
  '-vf', `${fit(p)},subtitles=${captionFile}${style ? `:force_style='${captionStyle(style)}'` : ''}`,
  ...encode(p, threads, hasAudio), output,
];

// ---------- loudness ----------

export interface Loudnorm {
  input_i: number;
  input_tp: number;
  input_lra: number;
  input_thresh: number;
  target_offset: number;
}

const LRA = 11;

export const measureArgs = (input: string, targetLufs: number, tp: number) => [
  ...info, '-i', input, '-vn', '-af', `loudnorm=I=${targetLufs}:TP=${tp}:LRA=${LRA}:print_format=json`, '-f', 'null', '-',
];

export function parseLoudnorm(stderr: string): Loudnorm {
  const m = stderr.match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (!m) throw new Error('loudnorm: no measurement in the output');
  const j = JSON.parse(m[0]) as Record<string, string>;
  const out = { input_i: +j.input_i, input_tp: +j.input_tp, input_lra: +j.input_lra, input_thresh: +j.input_thresh, target_offset: +j.target_offset };
  if (Object.values(out).some((x) => !Number.isFinite(x))) throw new Error('loudnorm: the audio is silent, so there is nothing to measure');
  return out;
}

/** Second pass: measured values in, `linear=true` so the dynamics stay and only the gain moves. Video is copied. */
export const normalizeArgs = (input: string, output: string, m: Loudnorm, targetLufs: number, tp: number, threads: number) => [
  ...base, '-y', '-i', input, '-map', '0:v?', '-map', '0:a',
  '-af', `loudnorm=I=${targetLufs}:TP=${tp}:LRA=${LRA}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
  '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '192k', '-movflags', '+faststart', '-threads', String(threads), output,
];

// ---------- template overlay ----------

/**
 * Lays a transparent overlay clip over the video. The video is fitted to the preset first, the overlay is
 * scaled to the same frame, and its timestamps are shifted to `start`. `-t` keeps the output as long as the video,
 * whatever the overlay does at the end.
 */
export const compositeArgs = (input: string, overlay: string, start: number, seconds: number, output: string, p: Preset, fps: number | null, threads: number, hasAudio: boolean) => {
  const { w, h } = PRESET[p];
  const graph = `[0:v]${fit(p)}${fps ? `,fps=${fps}` : ''}[bg];[1:v]scale=${w}:${h},setpts=PTS+${n(start)}/TB[ov];[bg][ov]overlay=format=auto:eof_action=pass[v]`;
  return [...base, '-y', '-i', input, '-i', overlay, '-filter_complex', graph, '-map', '[v]', ...(hasAudio ? ['-map', '0:a'] : []), '-t', n(seconds), ...encode(p, threads, hasAudio), output];
};

/** The overlay is rendered at a whole frame rate HyperFrames accepts. A video at 29.97 gets 30. */
export const overlayFps = (sourceFps: number) => ([24, 25, 30, 60].includes(Math.round(sourceFps)) ? Math.round(sourceFps) : 30);

// ---------- QC ----------

// Thresholds from docs/media-specs.md, "QC thresholds".
export const QC = { blackSeconds: 0.5, freezeSeconds: 2, silenceSeconds: 1.5, tpMaxDb: -1, lufsTolerance: 1, audioTailSeconds: 0.25 };

export const detectArgs = (input: string, hasAudio: boolean) => [
  ...info, '-i', input,
  '-vf', `blackdetect=d=${QC.blackSeconds}:pix_th=0.10,freezedetect=n=-60dB:d=${QC.freezeSeconds}`,
  ...(hasAudio ? ['-af', `silencedetect=n=-50dB:d=${QC.silenceSeconds}`] : []),
  '-f', 'null', '-',
];

export interface Span { start: number; duration: number }
export interface Detected { black: Span[]; freeze: Span[]; silence: Span[] }

/** Reads the three detectors' lines. A run that lasts to the end of the file is closed by the last frame. */
export function parseDetect(stderr: string, totalSeconds: number): Detected {
  const black = [...stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)].map((m) => ({ start: +m[1], duration: +m[3] }));
  const fs = [...stderr.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]);
  const fd = [...stderr.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => +m[1]);
  const freeze = fs.map((start, i) => ({ start, duration: fd[i] ?? Math.max(0, totalSeconds - start) }));
  const ss = [...stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const sd = [...stderr.matchAll(/silence_duration: ([\d.]+)/g)].map((m) => +m[1]);
  const silence = ss.map((start, i) => ({ start, duration: sd[i] ?? Math.max(0, totalSeconds - start) }));
  return { black, freeze, silence };
}

// ---------- thumbnails ----------

/** 1280 x 720 JPEG. `-ss` before `-i` seeks fast, and one frame is enough. Quality 3 keeps files well under 2 MB. */
export const thumbArgs = (input: string, at: number, output: string) => [
  ...base, '-y', '-ss', n(at), '-i', input, '-frames:v', '1',
  '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2', '-q:v', '3', output,
];
