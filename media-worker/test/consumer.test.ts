import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { processJob, type Deps, type MediaApi, type PublishedFile } from '../src/consumer.js';
import { makeRoot } from './fixtures.js';

const templatesDir = new URL('../templates', import.meta.url).pathname;

class FakeApi implements MediaApi {
  progressCalls: number[] = [];
  completed: { jobId: string; runId: string; result: unknown; outputs: PublishedFile[] }[] = [];
  failed: { jobId: string; runId: string; kind: string; message: string }[] = [];
  progress = async (_: string, f: number) => void this.progressCalls.push(f);
  complete = async (jobId: string, r: { runId: string; result: unknown; outputs: PublishedFile[] }) => void this.completed.push({ jobId, ...r });
  fail = async (jobId: string, r: { runId: string; kind: string; message: string }) => void this.failed.push({ jobId, ...r });
  assets: Parameters<MediaApi['registerAsset']>[0][] = [];
  health: [string, string, string | undefined][] = [];
  registerAsset = async (a: Parameters<MediaApi['registerAsset']>[0]) => {
    this.assets.push(a);
    return { id: `asset-${this.assets.length}` };
  };
  integrationHealth = async (p: string, h: string, reason?: string) => void this.health.push([p, h, reason]);
}

let root: string, scratch: string, api: FakeApi, deps: Deps;
beforeAll(() => {
  root = makeRoot(); // footage is read-only to every job, so one set of fixtures serves all the tests
});
beforeEach(() => {
  rmSync(join(root, 'renders'), { recursive: true, force: true });
  mkdirSync(join(root, 'renders'));
  scratch = mkdtempSync(join(tmpdir(), 'scratch-root-'));
  api = new FakeApi();
  deps = { api, root, scratch, templatesDir, minFreeDiskPercent: 0 };
});

const job = (params: unknown, over: Record<string, unknown> = {}) => ({ jobId: 'job-1', runId: 'run-1', params, ...over });
const proxy = (output = 'renders/run/proxy.mp4') => ({ type: 'proxy', input: 'footage/tone-10s.mp4', output });

describe('step 13: job integration', () => {
  it('runs the job, saves the output into renders/, and reports it with a checksum', async () => {
    await processJob(job(proxy()), deps);
    expect(existsSync(join(root, 'renders/run/proxy.mp4'))).toBe(true);
    expect(api.completed).toHaveLength(1);
    expect(api.completed[0]).toMatchObject({ jobId: 'job-1', runId: 'run-1', outputs: [{ path: 'renders/run/proxy.mp4', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }] });
    expect(api.failed).toEqual([]);
    expect(api.progressCalls.length).toBeGreaterThan(0);
  });
  it('removes the scratch folder after a successful job', async () => {
    await processJob(job(proxy()), deps);
    expect(readdirSync(scratch)).toEqual([]);
  });
  it('a QC job saves no file and returns the report as its result', async () => {
    await processJob(job({ type: 'qc', input: 'footage/tone-10s.mp4', preset: 'proxy' }), deps);
    expect(api.completed[0].outputs).toEqual([]);
    expect((api.completed[0].result as { checks: unknown[] }).checks.length).toBeGreaterThan(5);
  });
  it('an identical retry succeeds, and leaves one file', async () => {
    await processJob(job(proxy()), deps);
    const before = readFileSync(join(root, 'renders/run/proxy.mp4'));
    await processJob(job(proxy()), deps); // same job, same bytes: a lost reply must not turn into a failure
    expect(readFileSync(join(root, 'renders/run/proxy.mp4')).equals(before)).toBe(true);
    expect(readdirSync(join(root, 'renders/run'))).toEqual(['proxy.mp4']);
  });
  it('never overwrites an earlier version with different content', async () => {
    mkdirSync(join(root, 'renders/run'), { recursive: true });
    writeFileSync(join(root, 'renders/run/proxy.mp4'), 'an earlier render');
    await expect(processJob(job(proxy()), deps)).rejects.toThrow(/already exists/);
    expect(readFileSync(join(root, 'renders/run/proxy.mp4'), 'utf8')).toBe('an earlier render');
    expect(api.failed[0].kind).toBe('error');
  });
});

describe('failures', () => {
  it('reports a job that fails, and keeps scratch for the 24-hour sweep', async () => {
    await expect(processJob(job({ type: 'probe', input: 'footage/missing.mp4' }), deps)).rejects.toThrow(/not found/);
    expect(api.failed).toMatchObject([{ jobId: 'job-1', runId: 'run-1', kind: 'error', message: expect.stringMatching(/not found/) }]);
    expect(readdirSync(scratch)).toEqual(['job-1']);
  });
  it('rejects a malformed job without running it, and does not retry it', async () => {
    const err = await processJob(job({ type: 'probe', input: '../../etc/passwd' }), deps).catch((e) => e);
    expect(err.name).toBe('UnrecoverableError');
    expect(api.failed).toEqual([]); // no jobId to trust, so nothing is reported against it
  });
  it('fails at once when the NAS is not mounted', async () => {
    await expect(processJob(job(proxy()), { ...deps, root: mkdtempSync(join(tmpdir(), 'empty-')) })).rejects.toThrow(/NAS is not mounted/);
    expect(api.failed[0].kind).toBe('preflight');
    expect(readdirSync(scratch)).toEqual([]); // nothing started
  });
  it('fails at once when the NAS is low on space', async () => {
    await expect(processJob(job(proxy()), { ...deps, minFreeDiskPercent: 101 })).rejects.toThrow(/low on space/);
    expect(api.failed[0].kind).toBe('preflight');
  });
  it('rejects an unknown template', async () => {
    await expect(processJob(job(proxy(), { template: 'nope' }), deps)).rejects.toThrow(/unknown template/);
  });
});

describe('step 12: a job that runs too long is killed, and its scratch is removed', () => {
  it('times out', async () => {
    const slow = { type: 'cut_and_concat', input: 'footage/tone-10s.mp4', output: 'renders/run/slow.mp4', preset: 'master', segments: [{ inSeconds: 0, outSeconds: 10 }] };
    await expect(processJob(job(slow, { limits: { timeoutSeconds: 1 } }), deps)).rejects.toThrow(/timeout/);
    expect(api.failed[0].kind).toBe('timeout');
    expect(readdirSync(scratch)).toEqual([]);
    expect(existsSync(join(root, 'renders/run/slow.mp4'))).toBe(false);
    expect(api.completed).toEqual([]);
  });
});
