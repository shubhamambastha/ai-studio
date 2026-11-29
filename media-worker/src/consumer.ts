import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, stat, statfs } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { UnrecoverableError, Worker } from 'bullmq';
import { deadline, TimeoutError } from './exec.js';
import { runJob, type Output } from './jobs.js';
import { mediaJob, template as templateSchema, type Template } from './schemas.js';

/**
 * What the media worker asks of the API. The routes are the contract for part 2 (docs/build/09-video-worker.md,
 * "Contract with part 2"). The worker never writes a product record itself.
 */
export interface MediaApi {
  progress(jobId: string, fraction: number): Promise<void>;
  complete(jobId: string, r: { runId: string; result: unknown; outputs: PublishedFile[] }): Promise<void>;
  fail(jobId: string, r: { runId: string; kind: 'timeout' | 'preflight' | 'error'; message: string }): Promise<void>;
}

export interface PublishedFile { path: string; sha256: string; bytes: number }

export interface Deps {
  api: MediaApi;
  /** The NAS mount. */
  root: string;
  /** Local SSD. Each job gets `<scratch>/<jobId>/`. */
  scratch: string;
  templatesDir: string;
  minFreeDiskPercent: number;
}

export class PreflightError extends Error {}

/** Fail fast with a clear reason, before any work starts (docs/build/07, step 8). */
export async function preflight(root: string, minFreePercent: number): Promise<void> {
  const ok = await stat(join(root, 'renders')).then((s) => s.isDirectory(), () => false);
  if (!ok) throw new PreflightError(`NAS is not mounted: ${join(root, 'renders')} is missing`);
  const s = await statfs(root);
  const free = (s.bavail / s.blocks) * 100;
  if (free < minFreePercent) throw new PreflightError(`NAS is low on space: ${free.toFixed(1)}% free, need ${minFreePercent}%`);
}

export async function loadTemplate(dir: string, id: string): Promise<Template> {
  const raw = await readFile(join(dir, `${id}.json`), 'utf8').catch(() => {
    throw new UnrecoverableError(`unknown template: ${id}`);
  });
  const t = templateSchema.safeParse(JSON.parse(raw));
  if (!t.success) throw new UnrecoverableError(`template ${id} is invalid: ${t.error.message}`);
  return t.data;
}

const sha256 = (file: string) =>
  new Promise<string>((ok, bad) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('error', bad).on('end', () => ok(h.digest('hex')));
  });

/**
 * Copies a finished file from scratch into `renders/`. Earlier versions are kept, so an existing file with
 * different content is an error. The same content is fine: a retry after a lost reply must not fail.
 */
export async function publish(root: string, o: Output): Promise<PublishedFile> {
  const dest = resolve(root, o.dest);
  const sum = await sha256(o.file);
  const have = await sha256(dest).catch(() => null);
  if (have && have !== sum) throw new UnrecoverableError(`${o.dest} already exists with different content (versions are kept: use a new name)`);
  if (!have) {
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(o.file, `${dest}.part`);
    await rename(`${dest}.part`, dest); // a reader never sees half a file
  }
  return { path: o.dest, sha256: sum, bytes: (await stat(dest)).size };
}

export async function processJob(raw: unknown, d: Deps): Promise<void> {
  const parsed = mediaJob.safeParse(raw);
  // A malformed job cannot be fixed by running it again.
  if (!parsed.success) throw new UnrecoverableError(`invalid media job: ${parsed.error.message}`);
  const job = parsed.data;
  const scratch = join(d.scratch, job.jobId);
  let clean = false; // scratch stays after an ordinary failure, for the part 7 retention sweep (24 hours)

  try {
    await preflight(d.root, d.minFreeDiskPercent);
    const template = await loadTemplate(d.templatesDir, job.template);
    await rm(scratch, { recursive: true, force: true }); // left over from an earlier attempt
    await mkdir(scratch, { recursive: true });

    let last = 0;
    const progress = (f: number) => {
      if (Date.now() - last < 2000 && f < 1) return;
      last = Date.now();
      void d.api.progress(job.jobId, Math.round(f * 100) / 100).catch(() => {}); // progress is a courtesy, never a failure
    };

    const done = await runJob(
      { root: d.root, scratch, template, templatesDir: d.templatesDir, limits: job.limits, deadline: deadline(job.limits.timeoutSeconds), progress },
      job.params,
    );
    const outputs = [];
    for (const o of done.outputs) outputs.push(await publish(d.root, o));
    await d.api.complete(job.jobId, { runId: job.runId, result: done.result, outputs });
    clean = true;
  } catch (e) {
    const kind = e instanceof TimeoutError ? 'timeout' : e instanceof PreflightError ? 'preflight' : 'error';
    clean = kind === 'timeout'; // a killed job leaves a half-written file, so nothing in scratch is worth keeping
    await d.api.fail(job.jobId, { runId: job.runId, kind, message: (e as Error).message }).catch(() => {});
    throw e;
  } finally {
    if (clean) await rm(scratch, { recursive: true, force: true });
  }
}

export function redisConnection(url: string) {
  const u = new URL(url);
  return { host: u.hostname, port: Number(u.port || 6379), username: u.username || undefined, password: decodeURIComponent(u.password) || undefined, maxRetriesPerRequest: null };
}

/** One job at a time: CPU render, 6 to 8 cores (docs/build/README.md, "Open items"). */
export const startConsumer = (redisUrl: string, d: Deps) =>
  new Worker('media', (job) => processJob(job.data, d), { connection: redisConnection(redisUrl), concurrency: 1 });

export class HttpMediaApi implements MediaApi {
  constructor(private base: string, private token: string) {}

  private async post(path: string, body: unknown) {
    const res = await fetch(this.base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-token': this.token }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`POST ${path} -> ${res.status}`);
  }

  progress = (id: string, fraction: number) => this.post(`/internal/media-jobs/${id}/progress`, { fraction });
  complete = (id: string, r: Parameters<MediaApi['complete']>[1]) => this.post(`/internal/media-jobs/${id}/result`, r);
  fail = (id: string, r: Parameters<MediaApi['fail']>[1]) => this.post(`/internal/media-jobs/${id}/failure`, r);
}
