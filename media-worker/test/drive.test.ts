import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UnrecoverableError } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { processJob, type Deps, type MediaApi } from '../src/consumer.js';
import { loadCredentials, saveCredentials } from '../src/drive/credentials.js';
import { DriveError, DriveStorage, ReauthError, safeName, type Health } from '../src/drive/drive.js';
import { authorize } from '../src/drive/oauth.js';
import { FakeDrive } from './fake-drive.js';

const FOOT = 'footageFolder0001';
const DELIV = 'deliveryFolder001';
const OTHER = 'someOtherFolder01';
const md5 = (b: Buffer) => createHash('md5').update(b).digest('hex');
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

let drive: FakeDrive, root: string, sleeps: number[], health: [Health, string | undefined][];
beforeAll(async () => void (drive = await new FakeDrive().start()));
afterAll(() => drive.stop());
beforeEach(() => {
  drive.files.clear();
  Object.assign(drive, { refreshWorks: true, tokenCalls: 0, mediaGets: [], uploadPuts: [], sessionsStarted: 0, leakOutsiders: false, cutDownloadAfter: undefined, failures: [], corruptUploads: false });
  root = mkdtempSync(join(tmpdir(), 'drive-nas-'));
  for (const d of ['footage', 'renders']) mkdirSync(join(root, d));
  sleeps = [];
  health = [];
});

const storage = (over = {}) =>
  new DriveStorage({
    credentials: async () => ({ clientId: 'c', clientSecret: 's', refreshToken: 'r' }),
    footageFolderId: FOOT,
    deliveryFolderId: DELIV,
    apiBase: drive.base,
    tokenUrl: `${drive.base}/token`,
    sleep: async (ms) => void sleeps.push(ms),
    chunkBytes: 256 * 1024,
    onHealth: async (h, r) => void health.push([h, r]),
    ...over,
  });
const run = (seconds = 60) => ({ deadline: { at: Date.now() + seconds * 1000, seconds }, progress: () => {} });
const render = (name: string, data: Buffer) => (writeFileSync(join(root, 'renders', name), data), `renders/${name}`);

describe('credentials (step 2)', () => {
  const key = randomBytes(32).toString('hex');
  const file = () => join(mkdtempSync(join(tmpdir(), 'cred-')), 'drive.enc');
  it('round-trips, keeps the token out of the file, and is readable only by the owner', async () => {
    const f = file();
    await saveCredentials(f, key, { clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh-secret-123' });
    expect(readFileSync(f, 'utf8')).not.toContain('refresh-secret-123');
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(await loadCredentials(f, key)).toEqual({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh-secret-123' });
  });
  it('fails with the wrong key, and with an edited file', async () => {
    const f = file();
    await saveCredentials(f, key, { clientId: 'id', clientSecret: 's', refreshToken: 'r' });
    await expect(loadCredentials(f, randomBytes(32).toString('hex'))).rejects.toThrow();
    const j = JSON.parse(readFileSync(f, 'utf8'));
    j.data = Buffer.from('tampered').toString('base64');
    writeFileSync(f, JSON.stringify(j));
    await expect(loadCredentials(f, key)).rejects.toThrow();
    await expect(loadCredentials(f, 'short')).rejects.toThrow(/64 hex/);
  });
});

describe('step 1: the consent flow', () => {
  it('builds the consent URL, takes the redirect, and returns the refresh token', async () => {
    let seen!: URL;
    const token = await authorize({
      clientId: 'client-1',
      clientSecret: 'secret-1',
      tokenUrl: `${drive.base}/token`,
      onUrl: async (u) => {
        seen = new URL(u);
        const redirect = seen.searchParams.get('redirect_uri')!;
        const r = await fetch(`${redirect}?code=abc&state=${seen.searchParams.get('state')}`);
        expect(r.status).toBe(200);
      },
    });
    expect(token).toBe('refresh-for-abc');
    const q = seen.searchParams;
    expect(q.get('scope')).toBe('https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file');
    expect([q.get('access_type'), q.get('prompt'), q.get('code_challenge_method'), q.get('response_type')]).toEqual(['offline', 'consent', 'S256', 'code']);
    expect(q.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });
  it('rejects a redirect with the wrong state', async () => {
    await expect(
      authorize({ clientId: 'c', clientSecret: 's', tokenUrl: `${drive.base}/token`, onUrl: async (u) => void (await fetch(`${new URL(u).searchParams.get('redirect_uri')}?code=abc&state=forged`)) }),
    ).rejects.toThrow(/wrong state/);
  });
});

describe('step 3: list', () => {
  it('returns only files in the folder, skips folders, shortcuts and Docs, and handles a Unicode name', async () => {
    const a = drive.add('clip-a.mp4', 'aaa', [FOOT]);
    const u = drive.add('撮影 ビデオ.mp4', 'ユニコード', [FOOT]);
    drive.add('notes', '', [FOOT], 'application/vnd.google-apps.document');
    drive.add('sub', '', [FOOT], 'application/vnd.google-apps.folder');
    drive.add('link', '', [FOOT], 'application/vnd.google-apps.shortcut');
    drive.add('outside.mp4', 'zzz', [OTHER]);
    const files = await storage().list(FOOT);
    expect(files.map((f) => f.id).sort()).toEqual([a, u].sort());
    expect(files.find((f) => f.id === u)).toMatchObject({ name: '撮影 ビデオ.mp4', size: Buffer.byteLength('ユニコード'), md5: md5(Buffer.from('ユニコード')) });
  });
  it('never returns a file from outside the folder, even if Drive sends one', async () => {
    drive.add('mine.mp4', 'a', [FOOT]);
    drive.add('secret.mp4', 'b', [OTHER]);
    drive.leakOutsiders = true;
    expect((await storage().list(FOOT)).map((f) => f.name)).toEqual(['mine.mp4']);
  });
  it('refuses any folder but the configured one', async () => {
    await expect(storage().list(OTHER)).rejects.toThrow(/not the configured footage folder/);
    await expect(storage({ footageFolderId: undefined }).list(FOOT)).rejects.toThrow(/not configured/);
  });
});

describe('steps 4 and 5: intake', () => {
  it('downloads to staging, checks Drive\'s MD5, and records SHA-256', async () => {
    const data = randomBytes(5000);
    const id = drive.add('clip.mp4', data, [FOOT]);
    const r = await storage().intake(id, root, run());
    expect(r).toMatchObject({ id, name: 'clip.mp4', bytes: 5000, md5: md5(data), sha256: sha(data), path: `staging/${id}-${md5(data)}/clip.mp4` });
    expect(readFileSync(join(root, r.path)).equals(data)).toBe(true);
    expect(readdirSync(join(root, 'staging', `${id}-${md5(data)}`)).sort()).toEqual(['clip.mp4', 'intake.json']); // no .part left
  });
  it('keeps a Unicode file name out of the path, and the real name in the result', async () => {
    const id = drive.add('撮影 ビデオ.mp4', 'x'.repeat(100), [FOOT]);
    const r = await storage().intake(id, root, run());
    expect(r.name).toBe('撮影 ビデオ.mp4');
    expect(r.path).toMatch(/^staging\/[\w-]+\/[\w .()-]+\.mp4$/);
    expect(existsSync(join(root, r.path))).toBe(true);
  });
  it('is idempotent: a second call downloads nothing', async () => {
    const id = drive.add('clip.mp4', randomBytes(3000), [FOOT]);
    const a = await storage().intake(id, root, run());
    const gets = drive.mediaGets.length;
    expect(await storage().intake(id, root, run())).toEqual(a);
    expect(drive.mediaGets.length).toBe(gets);
  });
  it('gives a changed file its own folder', async () => {
    const id = drive.add('clip.mp4', 'version one', [FOOT]);
    const a = await storage().intake(id, root, run());
    drive.files.get(id)!.data = Buffer.from('version two!');
    const b = await storage().intake(id, root, run());
    expect(b.path).not.toBe(a.path);
    expect(readFileSync(join(root, a.path), 'utf8')).toBe('version one');
  });
  it('resumes a download that was cut mid-way, using a Range request', async () => {
    const data = randomBytes(1_500_000);
    const id = drive.add('big.mp4', data, [FOOT]);
    drive.cutDownloadAfter = 600_000;
    const r = await storage().intake(id, root, run());
    expect(r.md5).toBe(md5(data));
    expect(drive.mediaGets).toHaveLength(2);
    expect(drive.mediaGets[0].range).toBeUndefined();
    expect(drive.mediaGets[1].range).toMatch(/^bytes=\d{6,}-$/); // continued from where it stopped
    expect(readFileSync(join(root, r.path)).equals(data)).toBe(true);
  });
  it('picks up a leftover .part file from an earlier attempt', async () => {
    const data = randomBytes(300_000);
    const id = drive.add('clip.mp4', data, [FOOT]);
    const dir = join(root, `staging/${id}-${md5(data)}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'clip.mp4.part'), data.subarray(0, 100_000));
    await storage().intake(id, root, run());
    expect(drive.mediaGets).toEqual([{ range: 'bytes=100000-' }]);
  });
  it('gives up when a download makes no progress, and says so', async () => {
    const id = drive.add('clip.mp4', randomBytes(1000), [FOOT]);
    drive.failNext(/GET \/drive\/v3\/files\/[\w-]+$/, 500, 99, {}, {}, 1); // the metadata call passes, every download fails
    const err = await storage().intake(id, root, run()).catch((e) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect(err.message).toMatch(/gave up after 6 attempts/);
  });
  it('rejects a file that does not match Drive\'s MD5, and removes the bad copy', async () => {
    const id = drive.add('clip.mp4', 'honest bytes', [FOOT]);
    // Drive's metadata call says one MD5, the download carries other bytes.
    const lying: typeof fetch = async (u, i) => {
      const res = await fetch(u, i);
      if (String(u).includes('fields=')) return new Response(JSON.stringify({ ...(await res.json()), md5Checksum: '0'.repeat(32) }), { status: 200 });
      return res;
    };
    await expect(storage({ fetch: lying }).intake(id, root, run())).rejects.toThrow(/does not match Drive/);
    expect(readdirSync(join(root, `staging/${id}-${'0'.repeat(32)}`))).toEqual([]); // no .part to resume from, no finished file
  });
  it('refuses a file outside the footage folder, a Google Doc, and an empty file', async () => {
    const out = drive.add('out.mp4', 'x', [OTHER]);
    const doc = drive.add('doc', '', [FOOT], 'application/vnd.google-apps.document');
    const empty = drive.add('empty.mp4', '', [FOOT]);
    await expect(storage().intake(out, root, run())).rejects.toThrow(/not in the configured footage folder/);
    await expect(storage().intake(doc, root, run())).rejects.toThrow(/not a video file/);
    await expect(storage().intake(empty, root, run())).rejects.toThrow(/empty/);
    expect(existsSync(join(root, 'staging'))).toBe(false);
  });
});

describe('steps 6 and 7: delivery', () => {
  it('uploads in chunks into the delivery folder, and Drive\'s copy matches', async () => {
    const data = randomBytes(1_000_000);
    const r = await storage().deliver(render('final.mp4', data), DELIV, root, run());
    expect(r).toMatchObject({ name: 'final.mp4', bytes: 1_000_000, md5: md5(data), sha256: sha(data), alreadyDelivered: false, link: expect.stringContaining('drive.test') });
    const f = drive.files.get(r.driveFileId)!;
    expect(f.parents).toEqual([DELIV]);
    expect(f.data.equals(data)).toBe(true);
    expect(f.appProperties).toEqual({ aistudio_sha256: sha(data) });
    expect(drive.uploadPuts.length).toBe(4); // 1,000,000 bytes at 256 KiB
  });
  it('delivering the same file twice leaves one file in Drive', async () => {
    const path = render('final.mp4', randomBytes(400_000));
    const a = await storage().deliver(path, DELIV, root, run());
    const b = await storage().deliver(path, DELIV, root, run());
    expect(b).toMatchObject({ driveFileId: a.driveFileId, alreadyDelivered: true });
    expect(drive.inFolder(DELIV)).toHaveLength(1);
    expect(drive.sessionsStarted).toBe(1);
  });
  it('finds an earlier delivery even under a new file name', async () => {
    const data = randomBytes(10_000);
    const a = await storage().deliver(render('v1.mp4', data), DELIV, root, run());
    const b = await storage().deliver(render('v1-copy.mp4', data), DELIV, root, run());
    expect(b.driveFileId).toBe(a.driveFileId);
  });
  it('resumes an upload after a server error, from the offset Drive reports', async () => {
    const data = randomBytes(1_000_000);
    drive.failNext(/PUT \/upload\/session/, 503, 1, {}, {}, 2); // chunks 1 and 2 go through, the third fails
    const r = await storage().deliver(render('final.mp4', data), DELIV, root, run());
    expect(drive.files.get(r.driveFileId)!.data.equals(data)).toBe(true);
    expect(drive.sessionsStarted).toBe(1);
    expect(drive.uploadPuts.some((p) => p.startsWith('bytes */'))).toBe(true); // it asked where it was
    expect(drive.uploadPuts.filter((p) => p.startsWith('bytes 524288-'))).toHaveLength(1); // and did not resend chunk 2
  });
  it('starts a new session when the old one has expired', async () => {
    const data = randomBytes(600_000);
    drive.failNext(/PUT \/upload\/session/, 503, 1, {}, {}, 1);
    drive.failNext(/PUT \/upload\/session/, 404, 1, { error: { message: 'expired' } }, {}, 0); // the status query finds the session gone
    const r = await storage().deliver(render('final.mp4', data), DELIV, root, run());
    expect(drive.sessionsStarted).toBe(2);
    expect(drive.inFolder(DELIV)).toHaveLength(1);
    expect(drive.files.get(r.driveFileId)!.data.equals(data)).toBe(true);
  });
  it('deletes Drive\'s copy and fails when its MD5 does not match', async () => {
    drive.corruptUploads = true;
    await expect(storage().deliver(render('final.mp4', randomBytes(5000)), DELIV, root, run())).rejects.toThrow(/does not match/);
    expect(drive.inFolder(DELIV)).toHaveLength(0);
  });
  it('refuses another folder, a path outside renders/, an empty file, and a path that escapes', async () => {
    const path = render('final.mp4', randomBytes(100));
    writeFileSync(join(root, 'footage/raw.mp4'), 'raw');
    render('empty.mp4', Buffer.alloc(0));
    await expect(storage().deliver(path, OTHER, root, run())).rejects.toThrow(/not the configured delivery folder/);
    await expect(storage().deliver('footage/raw.mp4', DELIV, root, run())).rejects.toThrow(/only renders/);
    await expect(storage().deliver('renders/empty.mp4', DELIV, root, run())).rejects.toThrow(/empty/);
    await expect(storage().deliver('renders/../footage/raw.mp4', DELIV, root, run())).rejects.toThrow();
    expect(drive.inFolder(DELIV)).toHaveLength(0);
  });
});

describe('step 8: rate limits', () => {
  it.each([[429, {}], [403, { error: { errors: [{ reason: 'userRateLimitExceeded' }], message: 'slow down' } }], [503, {}]])('%i: backs off with doubling delays, then fails with a clear error', async (status, body) => {
    drive.failNext(/GET \/drive\/v3\/files$/, status, 99, body);
    const err = await storage().list(FOOT).catch((e) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect(err.message).toMatch(/gave up after 6 attempts/);
    expect(err.retryable).toBe(false);
    expect(sleeps).toHaveLength(5);
    sleeps.forEach((ms, i) => expect(ms).toBeGreaterThanOrEqual(1000 * 2 ** i));
    expect(sleeps[4]).toBeLessThan(1000 * 2 ** 4 + 300);
  });
  it('recovers when the limit lifts', async () => {
    drive.add('a.mp4', 'a', [FOOT]);
    drive.failNext(/GET \/drive\/v3\/files$/, 429, 2);
    expect(await storage().list(FOOT)).toHaveLength(1);
    expect(sleeps).toHaveLength(2);
  });
  it('waits at least as long as Retry-After says', async () => {
    drive.add('a.mp4', 'a', [FOOT]);
    drive.failNext(/GET \/drive\/v3\/files$/, 429, 1, {}, { 'retry-after': '7' });
    await storage().list(FOOT);
    expect(sleeps[0]).toBeGreaterThanOrEqual(7000);
  });
  it('does not retry an error that waiting cannot fix', async () => {
    drive.failNext(/GET \/drive\/v3\/files$/, 403, 99, { error: { errors: [{ reason: 'insufficientFilePermissions' }], message: 'no access' } });
    await expect(storage().list(FOOT)).rejects.toThrow(/403 insufficientFilePermissions/);
    expect(sleeps).toEqual([]);
  });
  it('gets a new access token once after a 401', async () => {
    drive.add('a.mp4', 'a', [FOOT]);
    drive.failNext(/GET \/drive\/v3\/files$/, 401, 1);
    expect(await storage().list(FOOT)).toHaveLength(1);
    expect(drive.tokenCalls).toBe(2);
  });
  it('reuses one access token across calls', async () => {
    const s = storage();
    await s.list(FOOT);
    await s.list(FOOT);
    expect(drive.tokenCalls).toBe(1);
  });
});

describe('step 9: reauthorization', () => {
  it('reports needs_reauth once, however many jobs hit it, and healthy again after a new token works', async () => {
    const s = storage();
    drive.refreshWorks = false;
    const e1 = await s.list(FOOT).catch((e) => e);
    await s.list(FOOT).catch(() => {});
    expect(e1).toBeInstanceOf(ReauthError);
    expect(e1).toBeInstanceOf(UnrecoverableError); // BullMQ will not retry it
    expect(health).toEqual([['needs_reauth', expect.stringMatching(/invalid_grant/)]]);
    expect(sleeps).toEqual([]); // no backoff for a token that will never work
    drive.refreshWorks = true;
    await s.list(FOOT);
    expect(health.map((h) => h[0])).toEqual(['needs_reauth', 'healthy']);
  });
  it('tries the report again if the API was down the first time', async () => {
    let up = false;
    const s = storage({ onHealth: async (h: Health) => { if (!up) throw new Error('api down'); health.push([h, undefined]); } });
    drive.refreshWorks = false;
    await s.list(FOOT).catch(() => {});
    up = true;
    await s.list(FOOT).catch(() => {});
    expect(health).toEqual([['needs_reauth', undefined]]);
  });
});

describe('the media queue', () => {
  const calls = { completed: [] as { jobId: string; result: any; outputs: unknown[] }[], failed: [] as { kind: string; message: string }[], assets: [] as any[], health: [] as string[] };
  const api: MediaApi = {
    progress: async () => {},
    complete: async (jobId, r) => void calls.completed.push({ jobId, ...r } as never),
    fail: async (_, r) => void calls.failed.push(r),
    registerAsset: async (a) => (calls.assets.push(a), { id: 'asset-1' }),
    integrationHealth: async (_, h) => void calls.health.push(h),
  };
  const deps = (drive?: DriveStorage): Deps => ({ api, root, scratch: mkdtempSync(join(tmpdir(), 'scr-')), templatesDir: new URL('../templates', import.meta.url).pathname, minFreeDiskPercent: 0, drive });
  const job = (params: unknown) => ({ jobId: 'job-1', runId: 'run-1', params });
  beforeEach(() => Object.assign(calls, { completed: [], failed: [], assets: [], health: [] }));

  it('drive_intake downloads, registers the asset once with its checksums, and reports the result', async () => {
    const data = randomBytes(2000);
    const id = drive.add('clip.mp4', data, [FOOT]);
    await processJob(job({ type: 'drive_intake', fileId: id }), deps(storage()));
    expect(calls.assets).toEqual([{ source: 'drive', sourceRef: id, storageUri: `staging/${id}-${md5(data)}/clip.mp4`, mimeType: 'video/mp4', sizeBytes: 2000, sha256: sha(data) }]);
    expect(calls.completed[0]).toMatchObject({ jobId: 'job-1', outputs: [], result: { id, assetId: 'asset-1', sha256: sha(data) } });
  });
  it('drive_list returns the folder\'s files', async () => {
    drive.add('a.mp4', 'a', [FOOT]);
    await processJob(job({ type: 'drive_list', folderId: FOOT }), deps(storage()));
    expect(calls.completed[0].result.files).toHaveLength(1);
  });
  it('drive_deliver uploads once even when the job is delivered twice', async () => {
    render('final.mp4', randomBytes(50_000));
    const p = { type: 'drive_deliver', input: 'renders/final.mp4', deliveryFolderId: DELIV };
    await processJob(job(p), deps(storage()));
    await processJob(job(p), deps(storage()));
    expect(calls.completed.map((c) => c.result.alreadyDelivered)).toEqual([false, true]);
    expect(drive.inFolder(DELIV)).toHaveLength(1);
  });
  it('a revoked token fails the job without a retry, and the integration is marked', async () => {
    drive.refreshWorks = false;
    const s = storage({ onHealth: async (h: Health) => void calls.health.push(h) });
    const err = await processJob(job({ type: 'drive_list', folderId: FOOT }), deps(s)).catch((e) => e);
    expect(err).toBeInstanceOf(UnrecoverableError);
    expect(calls.failed).toMatchObject([{ kind: 'error', message: expect.stringMatching(/Reauthorize/) }]);
    expect(calls.health).toEqual(['needs_reauth']);
  });
  it('fails clearly when Drive is not configured', async () => {
    await expect(processJob(job({ type: 'drive_list', folderId: FOOT }), deps())).rejects.toThrow(/not configured/);
  });
  it('rejects a malformed Drive ID before it reaches a query', async () => {
    const err = await processJob(job({ type: 'drive_intake', fileId: "x' or '1'='1" }), deps(storage())).catch((e) => e);
    expect(err).toBeInstanceOf(UnrecoverableError);
    expect(drive.mediaGets).toEqual([]);
  });
});

describe('safeName', () => {
  it('keeps plain names, replaces the rest, and never starts with a dot or contains a slash', () => {
    expect(safeName('clip 01 (final).mp4')).toBe('clip 01 (final).mp4');
    expect(safeName('撮影.mp4')).toBe('__.mp4');
    expect(safeName('../../etc/passwd')).toBe('_._.._etc_passwd');
    expect(safeName('.hidden')).toBe('_hidden');
    expect(safeName('a'.repeat(300) + '.mp4').length).toBe(120);
  });
});
