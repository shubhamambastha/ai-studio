// Runs the whole render chain on one clip, through the real consumer path (pre-flight, run, publish, cleanup)
// with a fake API. It is the footage pipeline's `render` and `qc` nodes, without the API and the queue:
//   probe -> cut_and_concat -> burn_captions -> render_template -> normalize_loudness -> qc -> thumbnail
//
//   npm run chain                         generated 10 s test clip, a test caption file, a temporary NAS folder
//   npm run chain -- --root /mnt/media --input footage/clip.mp4 --captions footage/clip.srt --segments 12-31,40-52.5
//
// Options: --root DIR  --input REL  --captions REL  --segments a-b,c-d  --preset master|proxy  --template ID
//          --title T --name N --role R  --start SECONDS  --cpus N
// The files stay in <root>/renders/<run>/ so you can watch the result. Exit code 1 if QC fails.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { processJob, type MediaApi, type PublishedFile } from '../src/consumer.js';
import type { QcReport } from '../src/jobs.js';
import type { ProbeResult } from '../src/ffmpeg.js';
import { hasChrome, hasFilter, makeRoot } from '../test/fixtures.js';

const { values: a } = parseArgs({
  options: {
    root: { type: 'string' }, input: { type: 'string' }, captions: { type: 'string' }, segments: { type: 'string' },
    preset: { type: 'string', default: 'master' }, template: { type: 'string', default: 'brand-title-v1' },
    title: { type: 'string', default: 'How I Edit Videos' }, name: { type: 'string', default: 'Shubham Ambastha' }, role: { type: 'string', default: 'Creator' },
    start: { type: 'string', default: '1' }, cpus: { type: 'string', default: '4' },
  },
});
if (a.preset !== 'master' && a.preset !== 'proxy') throw new Error('--preset is master or proxy');
const preset = a.preset;

const demo = !a.root;
const root = a.root ?? makeRoot();
const input = a.input ?? 'footage/tone-10s.mp4';
const captions = a.captions ?? (demo ? 'footage/captions.srt' : undefined);

// A fake API that keeps what the real one would store.
const done: Record<string, { result: unknown; outputs: PublishedFile[] }> = {};
const api: MediaApi = {
  progress: async () => {},
  complete: async (id, r) => void (done[id] = r),
  fail: async (id, r) => console.error(`  ! ${id} failed (${r.kind}): ${r.message}`),
  registerAsset: async () => { throw new Error('not used here'); },
  integrationHealth: async () => {},
};
const deps = {
  api, root, scratch: mkdtempSync(join(tmpdir(), 'chain-scratch-')), templatesDir: new URL('../templates', import.meta.url).pathname,
  minFreeDiskPercent: 0,
};
const limits = { timeoutSeconds: 3600, cpus: Number(a.cpus), memoryMb: 6144 };
const run = `${new Date().toISOString().slice(0, 10)}_youtube_${Math.random().toString(16).slice(2, 10)}`;
const dir = `renders/${run}`;

const timings: [string, number][] = [];
async function job(step: string, params: object, template = a.template!) {
  const jobId = `${run}-${step}`;
  const t = Date.now();
  await processJob({ jobId, runId: run, params, template, limits }, deps);
  timings.push([step, (Date.now() - t) / 1000]);
  return done[jobId];
}

// ---- probe, then decide the cut
const probe = (await job('probe', { type: 'probe', input })).result as ProbeResult;
console.log(`input   ${input}  ${probe.durationSeconds.toFixed(2)} s  ${probe.video?.width}x${probe.video?.height} @ ${probe.video?.fps}  audio: ${probe.audio ? 'yes' : 'no'}`);
const d = probe.durationSeconds;
const segments = a.segments
  ? a.segments.split(',').map((s) => { const [i, o] = s.split('-').map(Number); return { inSeconds: i, outSeconds: o }; })
  : [{ inSeconds: 0.5, outSeconds: d / 2 - 0.25 }, { inSeconds: d / 2 + 0.25, outSeconds: d - 0.5 }];
const planned = segments.reduce((n, s) => n + s.outSeconds - s.inSeconds, 0);
console.log(`cut     ${segments.length} segments, ${planned.toFixed(2)} s planned, preset ${preset}\n`);

// ---- the chain. Each step reads the file the one before it saved.
let cur = (await job('cut', { type: 'cut_and_concat', input, output: `${dir}/tmp_cut_v1.mp4`, preset, segments })).outputs[0].path;

if (!captions) console.log('skip    burn_captions: no --captions file');
else if (!hasFilter('subtitles')) console.log('skip    burn_captions: this FFmpeg has no subtitles filter (libass). The image has one');
else cur = (await job('captions', { type: 'burn_captions', input: cur, captions, output: `${dir}/tmp_captions_v1.mp4`, preset })).outputs[0].path;
const captioned = cur.includes('tmp_captions');

let titled = false;
if (!hasChrome()) console.log('skip    render_template: no browser for HyperFrames (set HYPERFRAMES_BROWSER_PATH)');
else {
  cur = (await job('template', { type: 'render_template', input: cur, output: `${dir}/tmp_template_v1.mp4`, preset, startSeconds: Number(a.start), title: a.title, name: a.name, role: a.role })).outputs[0].path;
  titled = true;
}

const final = (await job('loudness', { type: 'normalize_loudness', input: cur, output: `${dir}/${run.slice(0, 10)}_chain_${preset}_v1.mp4` })).outputs[0];

// ---- QC and thumbnails
const qc = (await job('qc', { type: 'qc', input: final.path, preset, expectedDurationSeconds: planned, cuts: segments.length - 1, captionsBurned: captioned })).result as QcReport;
const thumbs = (await job('thumbs', { type: 'thumbnail', input: final.path, outputPrefix: `${dir}/thumb`, timestamps: [0.25, 0.5, 0.75].map((f) => +(f * planned).toFixed(2)) })).outputs;

// ---- report
console.log('\nQC');
for (const c of qc.checks) console.log(`  ${c.status.toUpperCase().padEnd(7)} ${c.name.padEnd(26)} ${c.status === 'pass' ? JSON.stringify(c.measured) : (c.note ?? '') + (c.measured !== undefined ? `  [${JSON.stringify(c.measured)}]` : '')}`);
console.log(`  => ${qc.status.toUpperCase()}`);

console.log('\ntime (s)');
for (const [s, t] of timings) console.log(`  ${s.padEnd(10)} ${t.toFixed(1)}`);
console.log(`  ${'total'.padEnd(10)} ${timings.reduce((n, [, t]) => n + t, 0).toFixed(1)}  (${planned.toFixed(1)} s of video, ${limits.cpus} cpus)`);

console.log(`\nfinal   ${final.path}  ${(final.bytes / 1e6).toFixed(1)} MB  sha256 ${final.sha256.slice(0, 12)}…${captioned ? '  captions burned in' : ''}${titled ? '  title + lower third' : ''}`);
for (const t of thumbs) console.log(`thumb   ${t.path}`);
console.log(`\nopen ${join(root, final.path)}`);
process.exit(qc.status === 'fail' ? 1 : 0);
