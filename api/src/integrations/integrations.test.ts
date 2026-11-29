// Run: npm test. The Google flow runs against a stubbed fetch and a fake pool, so it needs no database and no Google.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { UnprocessableEntityException } from '@nestjs/common';

const dir = mkdtempSync(join(tmpdir(), 'drive-api-'));
const key = randomBytes(32).toString('hex');
process.env.SESSION_SECRET ??= 's'.repeat(32);
process.env.PUBLIC_ORIGIN = 'https://studio.test';
process.env.DRIVE_CREDENTIALS_FILE = join(dir, 'drive.enc');
process.env.DRIVE_CREDENTIAL_KEY = key;
const { open, seal } = await import('./credentials.js');
const { IntegrationsService } = await import('./integrations.service.js');
const { N8nService } = await import('../n8n/n8n.service.js');
const { clickupTasks } = await import('../internal/internal.schema.js');
const { driveAuthorize } = await import('./integrations.schema.js');
const { config } = await import('../config.js');

test('seal and open round-trip, keep the secret out of the file, and fail with the wrong key', async () => {
  const f = join(dir, 'a.enc');
  await seal(f, key, { clientId: 'id', refreshToken: 'refresh-secret-xyz' });
  assert.equal(readFileSync(f, 'utf8').includes('refresh-secret-xyz'), false);
  assert.deepEqual(await open(f, key), { clientId: 'id', refreshToken: 'refresh-secret-xyz' });
  await assert.rejects(open(f, randomBytes(32).toString('hex')));
  assert.equal(existsSync(`${f}.tmp`), false); // the rename left no half-written file
});

test('the ClickUp body: refs are unique, and a parent must be a task of its own in the batch', () => {
  const run = '11111111-1111-4111-8111-111111111111';
  const ok = { runId: run, tasks: [{ ref: 'E', name: 'Epic' }, { ref: 'T', name: 'Ticket', parentRef: 'E', points: 3, tags: ['bug'] }] };
  assert.equal(clickupTasks.safeParse(ok).success, true);
  assert.equal(clickupTasks.safeParse({ ...ok, tasks: [...ok.tasks, { ref: 'T', name: 'again' }] }).success, false);
  assert.equal(clickupTasks.safeParse({ runId: run, tasks: [{ ref: 'T', name: 'x', parentRef: 'missing' }] }).success, false);
  assert.equal(clickupTasks.safeParse({ runId: run, tasks: [{ ref: 'A', name: 'a' }, { ref: 'B', name: 'b', parentRef: 'A' }, { ref: 'C', name: 'c', parentRef: 'B' }] }).success, false); // a subtask of a subtask
  assert.equal(clickupTasks.safeParse({ runId: 'nope', tasks: ok.tasks }).success, false);
  assert.equal(clickupTasks.safeParse({ runId: run, tasks: [] }).success, false);
});

test('the authorize body refuses anything that is not shaped like a Google client', () => {
  assert.equal(driveAuthorize.safeParse({ clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-abc_DEF-123' }).success, true);
  assert.equal(driveAuthorize.safeParse({ clientId: 'x y', clientSecret: 'GOCSPX-abc_DEF-123' }).success, false);
  assert.equal(driveAuthorize.safeParse({ clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'a&b=c' }).success, false);
});

test('ClickUp without n8n or a list answers 422 with the reason, before touching the database', async () => {
  const n8n = new N8nService({} as never);
  await assert.rejects(n8n.createForRun({ runId: 'r', tasks: [{ ref: 'a', name: 'a' }] }), (e: Error) => e instanceof UnprocessableEntityException && /N8N_WEBHOOK_URL/.test(e.message));
  config.n8n.webhookUrl = 'http://n8n.test/webhook';
  config.n8n.webhookSecret = 'x';
  await assert.rejects(n8n.createForRun({ runId: 'r', tasks: [{ ref: 'a', name: 'a' }] }), /CLICKUP_LIST_ID is not set/);
  config.n8n.webhookUrl = config.n8n.webhookSecret = '';
});

// A pool that records what it is asked and answers nothing: the Google flow only reaches it through setHealth, which is replaced.
function service() {
  const svc = new IntegrationsService({ query: async () => ({ rows: [] }) } as never, {} as never);
  const health: unknown[][] = [];
  (svc as unknown as { setHealth: unknown }).setHealth = async (...a: unknown[]) => void health.push(a);
  const sent: { url: string; body: URLSearchParams }[] = [];
  let answer: () => Response = () => new Response(JSON.stringify({ refresh_token: 'rt-1' }));
  svc.fetchFn = (async (url: string, init: RequestInit) => (sent.push({ url, body: init.body as URLSearchParams }), answer())) as never;
  return { svc, health, sent, reply: (f: () => Response) => (answer = f) };
}
const cleanFiles = () => [config.drive.credentialsFile, `${config.drive.credentialsFile}.pending`].forEach((f) => rmSync(f, { force: true }));

test('authorize: the consent address has the right scopes and a state, and the secret stays out of it and off the disk in plain text', async () => {
  cleanFiles();
  const { svc } = service();
  const url = new URL(await svc.startDriveAuthorization('123-abc.apps.googleusercontent.com', 'GOCSPX-super_secret'));
  const q = url.searchParams;
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(q.get('scope'), 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file');
  assert.deepEqual([q.get('access_type'), q.get('prompt'), q.get('response_type')], ['offline', 'consent', 'code']);
  assert.equal(q.get('redirect_uri'), 'https://studio.test/api/v1/integrations/google_drive/callback');
  assert.match(q.get('state')!, /^[0-9a-f]{48}$/);
  assert.equal(url.toString().includes('super_secret'), false);
  assert.equal(readFileSync(`${config.drive.credentialsFile}.pending`, 'utf8').includes('super_secret'), false);
});

test('callback: a good state exchanges the code, saves the encrypted credentials once, and marks Drive healthy', async () => {
  cleanFiles();
  const { svc, health, sent } = service();
  const state = new URL(await svc.startDriveAuthorization('123-abc.apps.googleusercontent.com', 'GOCSPX-super_secret')).searchParams.get('state')!;
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'the-code', state }), { ok: true });
  assert.equal(sent[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(sent[0].body.get('code'), 'the-code');
  assert.equal(sent[0].body.get('client_secret'), 'GOCSPX-super_secret');
  assert.equal(sent[0].body.get('redirect_uri'), 'https://studio.test/api/v1/integrations/google_drive/callback');
  assert.deepEqual(await open(config.drive.credentialsFile, key), { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-super_secret', refreshToken: 'rt-1' });
  assert.deepEqual(health, [['google_drive', 'healthy']]);
  assert.equal(existsSync(`${config.drive.credentialsFile}.pending`), false);
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'the-code', state }), { ok: false, why: 'state' }); // the state works once
});

test('callback: a wrong state, an expired one, a refusal, a failed exchange and a missing refresh token each save nothing', async () => {
  const { svc, reply } = service();
  const begin = async () => new URL(await svc.startDriveAuthorization('123-abc.apps.googleusercontent.com', 'GOCSPX-super_secret')).searchParams.get('state')!;
  cleanFiles();

  let state = await begin();
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'c', state: 'f'.repeat(48) }), { ok: false, why: 'state' });
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'c' }), { ok: false, why: 'state' });
  assert.equal(existsSync(`${config.drive.credentialsFile}.pending`), true, 'a forged state does not burn the real one');

  assert.deepEqual(await svc.finishDriveAuthorization({ error: 'access_denied', state }), { ok: false, why: 'denied' });
  state = await begin();
  reply(() => new Response('{}', { status: 400 }));
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'c', state }), { ok: false, why: 'exchange' });
  state = await begin();
  reply(() => new Response('{}'));
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'c', state }), { ok: false, why: 'no_refresh_token' });
  assert.equal(existsSync(config.drive.credentialsFile), false);

  state = await begin();
  await seal(`${config.drive.credentialsFile}.pending`, key, { clientId: 'x', clientSecret: 'y', state, expires: Date.now() - 1 });
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'c', state }), { ok: false, why: 'state' });
});

test('without the credentials file settings, authorizing says what to set', async () => {
  const { svc } = service();
  const was = config.drive.credentialsFile;
  config.drive.credentialsFile = '';
  await assert.rejects(svc.startDriveAuthorization('123-abc.apps.googleusercontent.com', 'GOCSPX-super_secret'), UnprocessableEntityException);
  assert.deepEqual(await svc.finishDriveAuthorization({ code: 'c', state: 's' }), { ok: false, why: 'config' });
  assert.equal((await svc.testDrive()).ok, false);
  config.drive.credentialsFile = was;
});

test('test connection: a working token is healthy, a revoked one marks needs_reauth, no saved sign-in says so', async () => {
  cleanFiles();
  const { svc, health, reply } = service();
  assert.match((await svc.testDrive()).message, /Authorize Google Drive first/);
  await seal(config.drive.credentialsFile, key, { clientId: 'id', clientSecret: 'secret', refreshToken: 'rt' });

  reply(() => new Response(JSON.stringify({ access_token: 'a' })));
  assert.deepEqual(await svc.testDrive(), { ok: true, message: 'Google accepted the saved sign-in.', health: 'healthy' });
  reply(() => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }));
  const bad = await svc.testDrive();
  assert.equal(bad.ok, false);
  assert.equal(bad.health, 'needs_reauth');
  assert.match(bad.message, /Reauthorize/);
  assert.deepEqual(health.map((h) => h[1]), ['healthy', 'needs_reauth']);
  reply(() => new Response('{}', { status: 503 }));
  assert.match((await svc.testDrive()).message, /503/);
  assert.equal(health.length, 2); // an outage on Google's side says nothing about the sign-in
});
