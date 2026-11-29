import { cp, copyFile, mkdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, type Deadline } from './exec.js';
import * as ff from './ffmpeg.js';
import type { JobParams, Limits, Template } from './schemas.js';

/** What a handler is given. Everything it touches is in here: no globals, so tests can point it at a temp folder. */
export interface Ctx {
  /** The NAS mount, `/mnt/media` in production. */
  root: string;
  /** This job's own folder. The consumer creates it and removes it afterward. */
  scratch: string;
  template: Template;
  /** Where the template's overlay projects live. */
  templatesDir: string;
  limits: Limits;
  deadline: Deadline;
  /** 0 to 1. The consumer throttles what reaches the API. */
  progress: (fraction: number) => void;
}

/** A file made in scratch, and where it goes under the NAS root. The consumer publishes it. */
export interface Output { file: string; dest: string }
export interface Done { result: unknown; outputs: Output[] }

const READABLE = ['footage', 'broll', 'renders']; // quarantine and staging are never inputs

/** Resolves `footage/a.mp4` to a real path, and refuses anything that lands outside the readable folders. */
export async function inPath(root: string, rel: string): Promise<string> {
  const top = rel.split('/')[0];
  if (!READABLE.includes(top)) throw new Error(`input must be under ${READABLE.join(', ')}: ${rel}`);
  const real = await realpath(resolve(root, rel)).catch(() => {
    throw new Error(`input not found: ${rel}`);
  });
  const base = await realpath(resolve(root, top));
  if (!real.startsWith(base + sep)) throw new Error(`input escapes ${top}/: ${rel}`); // a symlink out of the share
  return real;
}

const fmt = (x: number) => Math.round(x * 1000) / 1000;

async function probe(c: Ctx, file: string) {
  const { stdout } = await run('ffprobe', ff.probeArgs(file), { deadline: c.deadline });
  return ff.parseProbe(stdout);
}

/** Runs FFmpeg and turns its `-progress` lines into a 0 to 1 fraction of `total` seconds. */
async function encode(c: Ctx, args: string[], total: number, cwd?: string) {
  await run('ffmpeg', args, {
    deadline: c.deadline,
    cwd,
    onStdoutLine: (l) => {
      const m = l.match(/^out_time_us=(\d+)/);
      if (m && total > 0) c.progress(Math.min(1, +m[1] / 1e6 / total));
    },
  });
}

const needVideo = (p: ff.ProbeResult, rel: string) => {
  if (!p.video) throw new Error(`no video stream in ${rel}`);
  return p.video;
};

async function measure(c: Ctx, file: string, target: number) {
  const { stderr } = await run('ffmpeg', ff.measureArgs(file, target, ff.QC.tpMaxDb), { deadline: c.deadline });
  return ff.parseLoudnorm(stderr);
}

// ---------- the jobs ----------

type Handler<T extends JobParams['type']> = (c: Ctx, p: Extract<JobParams, { type: T }>) => Promise<Done>;

const doProbe: Handler<'probe'> = async (c, p) => ({ result: await probe(c, await inPath(c.root, p.input)), outputs: [] });

const doProxy: Handler<'proxy'> = async (c, p) => {
  const src = await inPath(c.root, p.input);
  const info = await probe(c, src);
  needVideo(info, p.input);
  const out = join(c.scratch, 'proxy.mp4');
  await encode(c, ff.proxyArgs(src, out, c.limits.cpus, !!info.audio), info.durationSeconds);
  const made = await probe(c, out);
  return { result: { durationSeconds: fmt(made.durationSeconds), sourceSeconds: fmt(info.durationSeconds) }, outputs: [{ file: out, dest: p.output }] };
};

const doCut: Handler<'cut_and_concat'> = async (c, p) => {
  const src = await inPath(c.root, p.input);
  const info = await probe(c, src);
  const v = needVideo(info, p.input);
  const bad = p.segments.find((s) => s.outSeconds > info.durationSeconds + 0.05);
  if (bad) throw new Error(`segment ends at ${bad.outSeconds}s but ${p.input} is ${fmt(info.durationSeconds)}s long`);
  const graph = join(c.scratch, 'cut.filter');
  await writeFile(graph, ff.cutGraph(p.segments, p.preset, ff.targetFps(p.preset, v.fps), !!info.audio));
  const out = join(c.scratch, 'cut.mp4');
  const expected = p.segments.reduce((n, s) => n + s.outSeconds - s.inSeconds, 0);
  await encode(c, ff.cutArgs(src, graph, out, p.preset, c.limits.cpus, !!info.audio), expected);
  const made = await probe(c, out);
  return { result: { durationSeconds: fmt(made.durationSeconds), expectedSeconds: fmt(expected) }, outputs: [{ file: out, dest: p.output }] };
};

const doCaptions: Handler<'burn_captions'> = async (c, p) => {
  const src = await inPath(c.root, p.input);
  const info = await probe(c, src);
  needVideo(info, p.input);
  const ext = p.captions.slice(-3).toLowerCase();
  const capFile = `captions.${ext}`; // fixed name, copied into scratch, so the filter never escapes a path
  await copyFile(await inPath(c.root, p.captions), join(c.scratch, capFile));
  const out = join(c.scratch, 'captioned.mp4');
  // An .srt has no style of its own, so the template supplies it. An .ass file carries its own.
  const style = ext === 'srt' ? c.template.captionStyle : null;
  await encode(c, ff.captionsArgs(src, capFile, style, out, p.preset, c.limits.cpus, !!info.audio), info.durationSeconds, c.scratch);
  return { result: { durationSeconds: fmt((await probe(c, out)).durationSeconds), template: `${c.template.id}@${c.template.version}` }, outputs: [{ file: out, dest: p.output }] };
};

const doLoudness: Handler<'normalize_loudness'> = async (c, p) => {
  const src = await inPath(c.root, p.input);
  const info = await probe(c, src);
  if (!info.audio) throw new Error(`no audio stream in ${p.input}`);
  const target = p.targetLufs ?? c.template.loudnessTargetLufs;
  const before = await measure(c, src, target);
  const out = join(c.scratch, 'normalized.mp4');
  await encode(c, ff.normalizeArgs(src, out, before, target, ff.QC.tpMaxDb, c.limits.cpus), info.durationSeconds);
  const after = await measure(c, out, target); // the proof, not a promise: the QC job checks it again
  return {
    result: { targetLufs: target, beforeLufs: before.input_i, afterLufs: after.input_i, afterTruePeakDb: after.input_tp, template: `${c.template.id}@${c.template.version}` },
    outputs: [{ file: out, dest: p.output }],
  };
};

export type CheckStatus = 'pass' | 'fail' | 'flag' | 'skipped';
export interface Check { name: string; status: CheckStatus; measured?: unknown; expected?: unknown; note?: string }
export interface QcReport { status: 'pass' | 'flag' | 'fail'; checks: Check[]; probe: ff.ProbeResult }

const doQc: Handler<'qc'> = async (c, p) => {
  const src = await inPath(c.root, p.input);
  const info = await probe(c, src);
  const v = info.video;
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, measured: unknown, expected: unknown, note?: string, bad: CheckStatus = 'fail') =>
    checks.push({ name, status: ok ? 'pass' : bad, measured, expected, note: ok ? undefined : note });

  if (p.expectedDurationSeconds === undefined) checks.push({ name: 'duration', status: 'skipped', note: 'no planned duration given' });
  else {
    const tol = 0.1 + p.cuts / (v?.fps || 30); // 0.1 s, plus one frame per cut
    add('duration', Math.abs(info.durationSeconds - p.expectedDurationSeconds) <= tol, fmt(info.durationSeconds), `${fmt(p.expectedDurationSeconds)} ± ${fmt(tol)}`, 'Duration does not match the plan');
  }

  const want = ff.presetSize(p.preset);
  const fpsOk = !v ? false : p.preset === 'master' ? [24, 25, 30].some((f) => Math.abs(v.fps - f) < 0.01) : v.fps > 0;
  add('resolution_and_frame_rate', !!v && v.width === want.width && v.height === want.height && fpsOk,
    v && `${v.width}x${v.height} @ ${fmt(v.fps)}`, `${want.width}x${want.height} @ ${p.preset === 'master' ? '24, 25 or 30' : 'source rate'}`, 'Resolution or frame rate is not the preset');
  add('codec_and_pixel_format', v?.codec === 'h264' && v.pixFmt === 'yuv420p', v && `${v.codec} ${v.pixFmt}`, 'h264 yuv420p', 'Codec or pixel format is not the preset');

  const a = info.audio;
  add('audio_present', !!a && a.durationSeconds >= info.durationSeconds - ff.QC.audioTailSeconds, a ? `${fmt(a.durationSeconds)} s of ${fmt(info.durationSeconds)} s` : 'none', 'audio for the full duration', 'Audio is missing or stops early');

  if (a) {
    const target = p.targetLufs ?? c.template.loudnessTargetLufs;
    const m = await measure(c, src, target);
    add('integrated_loudness', Math.abs(m.input_i - target) <= ff.QC.lufsTolerance, `${m.input_i} LUFS`, `${target} ± ${ff.QC.lufsTolerance} LUFS`, 'Loudness is off target. Run normalize_loudness again');
    add('true_peak', m.input_tp <= ff.QC.tpMaxDb, `${m.input_tp} dBTP`, `<= ${ff.QC.tpMaxDb} dBTP`, 'True peak is too high. Run normalize_loudness again');
  } else for (const name of ['integrated_loudness', 'true_peak']) checks.push({ name, status: 'skipped', note: 'no audio' });

  // One decode runs black, freeze and silence detection together.
  const { stderr } = await run('ffmpeg', ff.detectArgs(src, !!a), { deadline: c.deadline });
  const d = ff.parseDetect(stderr, info.durationSeconds);
  const spans = (name: string, found: ff.Span[], expected: string, note: string) =>
    add(name, found.length === 0, found.length ? found.map((s) => `${fmt(s.start)}s for ${fmt(s.duration)}s`) : 'none', expected, note, 'flag');
  spans('black_frames', d.black, `no run of ${ff.QC.blackSeconds} s or more`, 'Black frames. Check they are planned');
  spans('frozen_frames', d.freeze, `no run of ${ff.QC.freezeSeconds} s or more`, 'Frozen picture. Check it is planned');
  if (a) spans('silence', d.silence, `no run of ${ff.QC.silenceSeconds} s or more`, 'Silence. Check it is planned');
  else checks.push({ name: 'silence', status: 'skipped', note: 'no audio' });

  // Reading caption text off a frame needs OCR or a person. Neither belongs in this job, so it says so.
  checks.push({ name: 'captions', status: 'skipped', note: p.captionsBurned ? 'captions were burned in: review the thumbnail frames at the caption times' : 'no captions burned in' });

  const status = checks.some((k) => k.status === 'fail') ? 'fail' : checks.some((k) => k.status === 'flag') ? 'flag' : 'pass';
  return { result: { status, checks, probe: info } satisfies QcReport, outputs: [] };
};

// HyperFrames runs from its pinned npm package, so the version that made a render is the version in the lockfile.
const HF_BIN = process.env.HYPERFRAMES_BIN ?? join(dirname(fileURLToPath(import.meta.resolve('hyperframes/package.json'))), 'bin/hyperframes.mjs');

/**
 * The environment for a renderer: nothing from the worker's own (no tokens), no telemetry, no update check,
 * and HOME inside scratch so its caches and config die with the job.
 */
const rendererEnv = (scratch: string): NodeJS.ProcessEnv => {
  // Without this HyperFrames would download its own Chrome (200 MB) into every job's HOME. A worker with no
  // network must fail here instead, with a clear reason. The image sets it to its Chromium.
  if (!process.env.HYPERFRAMES_BROWSER_PATH) throw new Error('HYPERFRAMES_BROWSER_PATH is not set: the media worker never downloads a browser');
  return {
  PATH: process.env.PATH,
  HOME: join(scratch, 'home'),
  HYPERFRAMES_NO_TELEMETRY: '1',
  DO_NOT_TRACK: '1',
  HYPERFRAMES_NO_UPDATE_CHECK: '1',
  HYPERFRAMES_BROWSER_PATH: process.env.HYPERFRAMES_BROWSER_PATH,
  };
};

const doRenderTemplate: Handler<'render_template'> = async (c, p) => {
  const ov = c.template.overlay;
  if (!ov) throw new Error(`template ${c.template.id} has no overlay`);
  const src = await inPath(c.root, p.input);
  const info = await probe(c, src);
  const v = needVideo(info, p.input);
  if (p.startSeconds >= info.durationSeconds) throw new Error(`startSeconds ${p.startSeconds} is past the end of ${p.input} (${fmt(info.durationSeconds)}s)`);

  // A copy, so the renderer's own files (cache, reports) never land in the template folder.
  const project = join(c.scratch, 'overlay');
  await cp(join(c.templatesDir, ov.project), project, { recursive: true });
  const vars = join(c.scratch, 'variables.json');
  await writeFile(vars, JSON.stringify({ title: p.title, name: p.name, role: p.role, accent: c.template.colours.primary ?? '#FFFFFF' }));

  await mkdir(join(c.scratch, 'home'));
  const clip = join(c.scratch, 'overlay.mov'); // ProRes 4444 with alpha: temporary, never published
  const started = Date.now();
  await run(
    process.execPath,
    [HF_BIN, 'render', project, '--format', 'mov', '--fps', String(ff.overlayFps(v.fps)), '-o', clip, '--variables', vars, '--workers', String(Math.min(c.limits.cpus, 4)), '--quiet', '--no-wait'],
    { deadline: c.deadline, cwd: c.scratch, env: rendererEnv(c.scratch) },
  );
  const rendered = Date.now() - started;
  c.progress(0.5);

  const out = join(c.scratch, 'templated.mp4');
  await encode(c, ff.compositeArgs(src, clip, p.startSeconds, info.durationSeconds, out, p.preset, ff.targetFps(p.preset, v.fps), c.limits.cpus, !!info.audio), info.durationSeconds);
  return {
    result: { durationSeconds: fmt((await probe(c, out)).durationSeconds), template: `${c.template.id}@${c.template.version}`, engine: ov.engine, overlayRenderMs: rendered },
    outputs: [{ file: out, dest: p.output }],
  };
};

const doThumbnails: Handler<'thumbnail'> = async (c, p) => {
  const src = await inPath(c.root, p.input);
  const info = await probe(c, src);
  needVideo(info, p.input);
  const late = p.timestamps.find((t) => t >= info.durationSeconds);
  if (late !== undefined) throw new Error(`timestamp ${late}s is past the end of ${p.input} (${fmt(info.durationSeconds)}s)`);
  const outputs: Output[] = [];
  for (const [i, t] of p.timestamps.entries()) {
    const file = join(c.scratch, `thumb_${i + 1}.jpg`);
    await run('ffmpeg', ff.thumbArgs(src, t, file), { deadline: c.deadline });
    outputs.push({ file, dest: `${p.outputPrefix}_${i + 1}.jpg` });
    c.progress((i + 1) / p.timestamps.length);
  }
  return { result: { count: outputs.length, timestamps: p.timestamps }, outputs };
};

export function runJob(c: Ctx, p: JobParams): Promise<Done> {
  switch (p.type) {
    case 'probe': return doProbe(c, p);
    case 'proxy': return doProxy(c, p);
    case 'cut_and_concat': return doCut(c, p);
    case 'burn_captions': return doCaptions(c, p);
    case 'normalize_loudness': return doLoudness(c, p);
    case 'qc': return doQc(c, p);
    case 'render_template': return doRenderTemplate(c, p);
    case 'thumbnail': return doThumbnails(c, p);
  }
}
