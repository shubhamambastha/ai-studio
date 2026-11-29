import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { deadline, run, TimeoutError } from '../src/exec.js';
import * as ff from '../src/ffmpeg.js';
import { inPath, runJob, type Ctx, type QcReport } from '../src/jobs.js';
import { jobParams, mediaJob, template, type JobParams } from '../src/schemas.js';
import { hasFilter, makeRoot } from './fixtures.js';

const tpl = template.parse(JSON.parse(readFileSync(new URL('../templates/brand-title-v1.json', import.meta.url), 'utf8')));
let root: string;

beforeAll(() => {
  root = makeRoot();
});

const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  root,
  scratch: mkdtempSync(join(tmpdir(), 'scratch-')),
  template: tpl,
  limits: { timeoutSeconds: 60, cpus: 2, memoryMb: 2048 },
  deadline: deadline(60),
  progress: () => {},
  ...over,
});

/** Runs a job, and copies each output into the fake NAS so the next job can read it, as the consumer would. */
async function go(p: JobParams, c = ctx()) {
  const done = await runJob(c, jobParams.parse(p));
  for (const o of done.outputs) {
    mkdirSync(dirname(join(root, o.dest)), { recursive: true });
    copyFileSync(o.file, join(root, o.dest));
  }
  return done;
}

const dur = (rel: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(root, rel)], { encoding: 'utf8' }));

describe('schemas: a job carries values, never commands', () => {
  const bad = (p: unknown) => expect(jobParams.safeParse(p).success).toBe(false);
  it('rejects traversal, absolute paths and shell characters', () => {
    bad({ type: 'probe', input: '../etc/passwd' });
    bad({ type: 'probe', input: 'footage/../../x.mp4' });
    bad({ type: 'probe', input: '/etc/passwd' });
    bad({ type: 'probe', input: 'footage/a.mp4; rm -rf /' });
    bad({ type: 'probe', input: 'footage/$(id).mp4' });
  });
  it('writes only to renders/', () => {
    bad({ type: 'proxy', input: 'footage/a.mp4', output: 'footage/overwrite.mp4' });
    bad({ type: 'proxy', input: 'footage/a.mp4', output: 'renders/a.sh' });
  });
  it('rejects a cut list that overlaps, runs backwards, or is empty', () => {
    const cut = (segments: unknown) => ({ type: 'cut_and_concat', input: 'footage/a.mp4', output: 'renders/o.mp4', preset: 'proxy', segments });
    bad(cut([{ inSeconds: 0, outSeconds: 5 }, { inSeconds: 4, outSeconds: 8 }]));
    bad(cut([{ inSeconds: 5, outSeconds: 2 }]));
    bad(cut([]));
  });
  it('has no field that takes a filter or an argument string', () => {
    const r = jobParams.safeParse({ type: 'proxy', input: 'footage/a.mp4', output: 'renders/o.mp4', vf: 'drawtext=...' });
    expect(r.success && 'vf' in r.data).toBe(false); // unknown keys are dropped, never passed on
  });
  it('rejects a job id that is not a plain folder name', () => {
    expect(mediaJob.safeParse({ jobId: '../x', runId: 'r', params: { type: 'probe', input: 'footage/a.mp4' } }).success).toBe(false);
  });
  it('rejects a template with a quote or comma in a font name', () => {
    expect(template.safeParse({ ...tpl, captionStyle: { ...tpl.captionStyle, fontName: "Evil',Outline=99" } }).success).toBe(false);
  });
});

describe('inPath', () => {
  it('only reads footage, broll and renders', async () => {
    await expect(inPath(root, 'quarantine/x.mp4')).rejects.toThrow(/must be under/);
    await expect(inPath(root, 'staging/x.mp4')).rejects.toThrow(/must be under/);
    await expect(inPath(root, 'footage/missing.mp4')).rejects.toThrow(/not found/);
  });
  it('refuses a symlink that leaves the folder', async () => {
    symlinkSync('/etc/hosts', join(root, 'footage/escape.txt'));
    await expect(inPath(root, 'footage/escape.txt')).rejects.toThrow(/escapes/);
  });
});

describe('pure parsers', () => {
  it('turns hex colours into ASS colours (BGR)', () => {
    expect(ff.captionStyle({ ...tpl.captionStyle, primaryColour: '#1F6FEB' })).toContain('PrimaryColour=&H00EB6F1F');
  });
  it('builds a graph with one trim per segment and a concat', () => {
    const g = ff.cutGraph([{ inSeconds: 1, outSeconds: 3 }, { inSeconds: 5, outSeconds: 8 }], 'proxy', null, true);
    expect(g).toContain('concat=n=2:v=1:a=1[v][a]');
    expect(g).toContain('trim=start=5.000000:end=8.000000');
  });
  it('keeps 24 and 25 fps for master, and uses 30 for the rest', () => {
    expect([24, 25, 29.97, 30, 50, 60].map((f) => ff.targetFps('master', f))).toEqual([24, 25, 30, 30, 30, 30]);
    expect(ff.targetFps('proxy', 29.97)).toBeNull();
  });
  it('reads the detectors, and closes a run that lasts to the end', () => {
    const d = ff.parseDetect('black_start:3 black_end:6 black_duration:3\nlavfi.freezedetect.freeze_start: 7\nsilence_start: 8.5\n', 10);
    expect(d.black).toEqual([{ start: 3, duration: 3 }]);
    expect(d.freeze).toEqual([{ start: 7, duration: 3 }]);
    expect(d.silence).toEqual([{ start: 8.5, duration: 1.5 }]);
  });
  it('reads a loudnorm block, and says so when the audio is silent', () => {
    const ok = '{ "input_i" : "-23.50", "input_tp" : "-9.10", "input_lra" : "0.00", "input_thresh" : "-34.00", "output_i" : "-14", "target_offset" : "0.10" }';
    expect(ff.parseLoudnorm(`noise\n${ok}`).input_i).toBe(-23.5);
    expect(() => ff.parseLoudnorm(ok.replace('"-23.50"', '"-inf"'))).toThrow(/silent/);
  });
});

describe('step 2: probe', () => {
  it('returns the known values of the test clip', async () => {
    const { result } = await go({ type: 'probe', input: 'footage/tone-10s.mp4' });
    const p = result as ff.ProbeResult;
    expect(p.durationSeconds).toBeCloseTo(10, 1);
    expect(p.video).toMatchObject({ codec: 'h264', width: 1280, height: 720, fps: 25, pixFmt: 'yuv420p' });
    expect(p.audio).toMatchObject({ codec: 'aac', channels: 2, sampleRate: 48000 });
  });
  it('reports no audio as null', async () => {
    expect(((await go({ type: 'probe', input: 'footage/no-audio.mp4' })).result as ff.ProbeResult).audio).toBeNull();
  });
});

describe('step 3: proxy', () => {
  it('is 960x540 h264 and as long as the original, within 0.1 s', async () => {
    await go({ type: 'proxy', input: 'footage/tone-10s.mp4', output: 'renders/t/proxy.mp4' });
    const p = (await go({ type: 'probe', input: 'renders/t/proxy.mp4' })).result as ff.ProbeResult;
    expect(p.video).toMatchObject({ width: 960, height: 540, codec: 'h264', profile: 'Main' });
    expect(p.audio).toMatchObject({ codec: 'aac', sampleRate: 48000 });
    expect(Math.abs(p.durationSeconds - 10)).toBeLessThan(0.1);
  });
  it('reports progress from FFmpeg', async () => {
    const seen: number[] = [];
    await go({ type: 'proxy', input: 'footage/tone-10s.mp4', output: 'renders/t/proxy2.mp4' }, ctx({ progress: (f) => seen.push(f) }));
    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBeGreaterThan(0.9);
  });
});

describe('step 4: cut and concatenate', () => {
  it('outputs the sum of the segments, within one frame', async () => {
    const segs = [{ inSeconds: 1, outSeconds: 3 }, { inSeconds: 5, outSeconds: 8.5 }, { inSeconds: 9, outSeconds: 10 }];
    const { result } = await go({ type: 'cut_and_concat', input: 'footage/tone-10s.mp4', output: 'renders/t/cut.mp4', preset: 'proxy', segments: segs });
    expect(Math.abs(dur('renders/t/cut.mp4') - 6.5)).toBeLessThanOrEqual(1 / 25 + 0.01);
    expect((result as { expectedSeconds: number }).expectedSeconds).toBe(6.5);
  });
  it('refuses a segment past the end of the source', async () => {
    await expect(go({ type: 'cut_and_concat', input: 'footage/tone-10s.mp4', output: 'renders/t/x.mp4', preset: 'proxy', segments: [{ inSeconds: 8, outSeconds: 12 }] })).rejects.toThrow(/12s but/);
  });
  it('cuts a clip with no audio', async () => {
    await go({ type: 'cut_and_concat', input: 'footage/no-audio.mp4', output: 'renders/t/cut-na.mp4', preset: 'proxy', segments: [{ inSeconds: 0, outSeconds: 2 }] });
    expect(Math.abs(dur('renders/t/cut-na.mp4') - 2)).toBeLessThanOrEqual(1 / 30 + 0.01);
  });
});

describe('step 5: burn captions', () => {
  const live = hasFilter('subtitles'); // needs libass: the Docker image has it, a stock Homebrew build does not
  it.skipIf(!live)('shows the caption at its time and not before', async () => {
    await go({ type: 'burn_captions', input: 'footage/tone-10s.mp4', captions: 'footage/captions.srt', output: 'renders/t/cap.mp4', preset: 'proxy' });
    // The caption sits in the bottom quarter. A frame with white text there differs from the same crop with none.
    const crop = (t: number) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', join(root, 'renders/t/cap.mp4'), '-frames:v', '1', '-vf', 'crop=iw:ih*0.25:0:ih*0.75,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1e8 });
    const whites = (b: Buffer) => b.filter((x) => x > 250).length;
    expect(whites(crop(2))).toBeGreaterThan(whites(crop(4)) + 50); // text at 2 s, none at 4 s
  });
  it.skipIf(live)('is skipped here: this FFmpeg has no subtitles filter', () => {});
});

describe('step 6: loudness', () => {
  it('lands within 0.5 LU of the target', async () => {
    const { result } = await go({ type: 'normalize_loudness', input: 'footage/tone-10s.mp4', output: 'renders/t/norm.mp4' });
    const r = result as { beforeLufs: number; afterLufs: number; afterTruePeakDb: number };
    expect(r.beforeLufs).toBeLessThan(-20); // the fixture is quiet, so there is something to fix
    expect(Math.abs(r.afterLufs + 14)).toBeLessThanOrEqual(0.5);
    expect(r.afterTruePeakDb).toBeLessThanOrEqual(-1);
  });
  it('follows the template target: editing the JSON changes the output', async () => {
    const quiet = { ...tpl, loudnessTargetLufs: -20 };
    const { result } = await go({ type: 'normalize_loudness', input: 'footage/tone-10s.mp4', output: 'renders/t/norm20.mp4' }, ctx({ template: quiet }));
    expect(Math.abs((result as { afterLufs: number }).afterLufs + 20)).toBeLessThanOrEqual(0.5);
  });
  it('says so when there is no audio', async () => {
    await expect(go({ type: 'normalize_loudness', input: 'footage/no-audio.mp4', output: 'renders/t/x.mp4' })).rejects.toThrow(/no audio/);
  });
});

describe('step 7: QC', () => {
  const qc = async (input: string, over: Record<string, unknown> = {}) =>
    (await go({ type: 'qc', input, preset: 'proxy', ...over } as JobParams)).result as QcReport;
  const by = (r: QcReport, name: string) => r.checks.find((c) => c.name === name)!;

  it('flags the deliberately black section, with its position', async () => {
    await go({ type: 'proxy', input: 'footage/black-middle.mp4', output: 'renders/t/black.mp4' });
    const r = await qc('renders/t/black.mp4');
    expect(by(r, 'black_frames').status).toBe('flag');
    expect(by(r, 'black_frames').measured).toEqual([expect.stringMatching(/^3(\.\d+)?s for 3(\.\d+)?s$/)]);
  });
  it('flags unplanned silence', async () => {
    await go({ type: 'proxy', input: 'footage/silence-3s.mp4', output: 'renders/t/sil.mp4' });
    expect(by(await qc('renders/t/sil.mp4'), 'silence').status).toBe('flag');
  });
  it('fails a file with no audio, and skips the loudness checks', async () => {
    await go({ type: 'proxy', input: 'footage/no-audio.mp4', output: 'renders/t/na.mp4' });
    const r = await qc('renders/t/na.mp4');
    expect(by(r, 'audio_present').status).toBe('fail');
    expect(by(r, 'integrated_loudness').status).toBe('skipped');
    expect(r.status).toBe('fail');
  });
  it('fails the wrong resolution, and a duration that does not match the plan', async () => {
    const r = await qc('footage/tone-10s.mp4', { expectedDurationSeconds: 7 });
    expect(by(r, 'resolution_and_frame_rate').status).toBe('fail'); // 1280x720 is not the proxy preset
    expect(by(r, 'duration').status).toBe('fail');
  });
  it('fails loudness off target and says to normalise again', async () => {
    const r = await qc('footage/tone-10s.mp4');
    expect(by(r, 'integrated_loudness')).toMatchObject({ status: 'fail', note: expect.stringMatching(/normalize_loudness/) });
  });

  it('cut, normalise and QC a master render end to end: pass', async () => {
    const segs = [{ inSeconds: 0.5, outSeconds: 4 }, { inSeconds: 6, outSeconds: 9.5 }];
    await go({ type: 'cut_and_concat', input: 'footage/tone-10s.mp4', output: 'renders/e2e/cut.mp4', preset: 'master', segments: segs });
    await go({ type: 'normalize_loudness', input: 'renders/e2e/cut.mp4', output: 'renders/e2e/master.mp4' });
    const r = await qc('renders/e2e/master.mp4', { preset: 'master', expectedDurationSeconds: 7, cuts: 2 });
    expect(r.checks.filter((c) => c.status === 'fail' || c.status === 'flag')).toEqual([]);
    expect(r.status).toBe('pass');
    expect(r.probe.video).toMatchObject({ width: 1920, height: 1080, fps: 25, profile: 'High' });
  });
});

describe('step 8: thumbnails', () => {
  it('writes one 1280x720 JPEG per timestamp, under 2 MB', async () => {
    const { outputs } = await go({ type: 'thumbnail', input: 'footage/tone-10s.mp4', outputPrefix: 'renders/t/thumb', timestamps: [1, 5, 9.5] });
    expect(outputs.map((o) => o.dest)).toEqual(['renders/t/thumb_1.jpg', 'renders/t/thumb_2.jpg', 'renders/t/thumb_3.jpg']);
    for (const o of outputs) {
      expect(statSync(join(root, o.dest)).size).toBeLessThan(2_000_000);
      const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', join(root, o.dest)], { encoding: 'utf8' }));
      expect([p.streams[0].width, p.streams[0].height]).toEqual([1280, 720]);
    }
  });
  it('the frames differ, so each one is from its own timestamp', async () => {
    const md5 = (rel: string) => createHash('md5').update(readFileSync(join(root, rel))).digest('hex');
    expect(md5('renders/t/thumb_1.jpg')).not.toBe(md5('renders/t/thumb_2.jpg'));
  });
  it('refuses a timestamp past the end', async () => {
    await expect(go({ type: 'thumbnail', input: 'footage/tone-10s.mp4', outputPrefix: 'renders/t/late', timestamps: [10] })).rejects.toThrow(/past the end/);
  });
});

describe('step 12: limits', () => {
  it('kills a process at the deadline', async () => {
    const t = Date.now();
    await expect(run('sleep', ['30'], { deadline: deadline(0.3) })).rejects.toBeInstanceOf(TimeoutError);
    expect(Date.now() - t).toBeLessThan(3000);
  });
  it('kills a real FFmpeg render that runs too long', async () => {
    const c = ctx({ deadline: { at: Date.now() + 400, seconds: 0.4 } });
    await expect(runJob(c, jobParams.parse({ type: 'proxy', input: 'footage/tone-10s.mp4', output: 'renders/t/slow.mp4' }))).rejects.toBeInstanceOf(TimeoutError);
    expect(existsSync(join(root, 'renders/t/slow.mp4'))).toBe(false);
  });
  it('lists no leftovers after a clean run', () => {
    expect(readdirSync(root).sort()).toEqual(['broll', 'footage', 'renders']);
  });
});
