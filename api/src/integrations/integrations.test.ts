// Run: npm test. The Google flow runs against a stubbed fetch and a fake pool, so it needs no database and no Google.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';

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
const { googleAuthorize } = await import('./integrations.schema.js');
const { config } = await import('../config.js');
const { IntegrationsController } = await import('./integrations.controller.js');
const { signSession } = await import('../auth/session.js');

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
  assert.equal(googleAuthorize.safeParse({ clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-abc_DEF-123' }).success, true);
  assert.equal(googleAuthorize.safeParse({ clientId: 'x y', clientSecret: 'GOCSPX-abc_DEF-123' }).success, false);
  assert.equal(googleAuthorize.safeParse({ clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'a&b=c' }).success, false);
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
  const url = new URL(await svc.startAuthorization('google_drive', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-super_secret' }));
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
  const state = new URL(await svc.startAuthorization('google_drive', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-super_secret' })).searchParams.get('state')!;
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'the-code', state }), { ok: true });
  assert.equal(sent[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(sent[0].body.get('code'), 'the-code');
  assert.equal(sent[0].body.get('client_secret'), 'GOCSPX-super_secret');
  assert.equal(sent[0].body.get('redirect_uri'), 'https://studio.test/api/v1/integrations/google_drive/callback');
  assert.deepEqual(await open(config.drive.credentialsFile, key), { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-super_secret', refreshToken: 'rt-1' });
  assert.deepEqual(health, [['google_drive', 'healthy']]);
  assert.equal(existsSync(`${config.drive.credentialsFile}.pending`), false);
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'the-code', state }), { ok: false, why: 'state' }); // the state works once
});

test('callback: a wrong state, an expired one, a refusal, a failed exchange and a missing refresh token each save nothing', async () => {
  const { svc, reply } = service();
  const begin = async () => new URL(await svc.startAuthorization('google_drive', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-super_secret' })).searchParams.get('state')!;
  cleanFiles();

  let state = await begin();
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'c', state: 'f'.repeat(48) }), { ok: false, why: 'state' });
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'c' }), { ok: false, why: 'state' });
  assert.equal(existsSync(`${config.drive.credentialsFile}.pending`), true, 'a forged state does not burn the real one');

  assert.deepEqual(await svc.finishAuthorization('google_drive', { error: 'access_denied', state }), { ok: false, why: 'denied' });
  state = await begin();
  reply(() => new Response('{}', { status: 400 }));
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'c', state }), { ok: false, why: 'exchange' });
  state = await begin();
  reply(() => new Response('{}'));
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'c', state }), { ok: false, why: 'no_refresh_token' });
  assert.equal(existsSync(config.drive.credentialsFile), false);

  state = await begin();
  await seal(`${config.drive.credentialsFile}.pending`, key, { clientId: 'x', clientSecret: 'y', state, expires: Date.now() - 1 });
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'c', state }), { ok: false, why: 'state' });
});

test('without the credentials file settings, authorizing says what to set', async () => {
  const { svc } = service();
  const was = config.drive.credentialsFile;
  config.drive.credentialsFile = '';
  await assert.rejects(svc.startAuthorization('google_drive', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-super_secret' }), UnprocessableEntityException);
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'c', state: 's' }), { ok: false, why: 'config' });
  assert.equal((await svc.testGoogle('google_drive')).ok, false);
  config.drive.credentialsFile = was;
});

test('test connection: a working token is healthy, a revoked one marks needs_reauth, no saved sign-in says so', async () => {
  cleanFiles();
  const { svc, health, reply } = service();
  assert.match((await svc.testGoogle('google_drive')).message, /Authorize Google Drive first/);
  await seal(config.drive.credentialsFile, key, { clientId: 'id', clientSecret: 'secret', refreshToken: 'rt' });

  reply(() => new Response(JSON.stringify({ access_token: 'a' })));
  assert.deepEqual(await svc.testGoogle('google_drive'), { ok: true, message: 'Google accepted the saved sign-in.', health: 'healthy' });
  reply(() => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }));
  const bad = await svc.testGoogle('google_drive');
  assert.equal(bad.ok, false);
  assert.equal(bad.health, 'needs_reauth');
  assert.match(bad.message, /Reauthorize/);
  assert.deepEqual(health.map((h) => h[1]), ['healthy', 'needs_reauth']);
  reply(() => new Response('{}', { status: 503 }));
  assert.match((await svc.testGoogle('google_drive')).message, /503/);
  assert.equal(health.length, 2); // an outage on Google's side says nothing about the sign-in
});

test('YouTube: its own file, callback and read-only scopes, and a sign-in without the analytics permission is refused', async () => {
  cleanFiles();
  const { svc, health, reply } = service();
  const begin = async () => new URL(await svc.startAuthorization('youtube_analytics', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-super_secret' })).searchParams;
  let q = await begin();
  assert.equal(q.get('redirect_uri'), 'https://studio.test/api/v1/integrations/youtube_analytics/callback');
  const scopes = q.get('scope')!.split(' ');
  assert.equal(scopes.every((s) => s.endsWith('.readonly')), true);
  assert.deepEqual(await svc.finishAuthorization('google_drive', { code: 'c', state: q.get('state')! }), { ok: false, why: 'state' }); // a state belongs to one provider

  reply(() => new Response(JSON.stringify({ refresh_token: 'rt', scope: scopes[0] })));
  assert.deepEqual(await svc.finishAuthorization('youtube_analytics', { code: 'c', state: q.get('state')! }), { ok: false, why: 'denied' });
  assert.equal(await svc.hasSignIn('youtube_analytics'), false);

  q = await begin();
  reply(() => new Response(JSON.stringify({ refresh_token: 'rt', scope: scopes.slice(0, 2).join(' ') }))); // revenue unticked is fine
  assert.deepEqual(await svc.finishAuthorization('youtube_analytics', { code: 'c', state: q.get('state')! }), { ok: true });
  assert.equal(await svc.hasSignIn('youtube_analytics'), true);
  assert.equal(await svc.hasSignIn('google_drive'), false);
  assert.deepEqual(health, [['youtube_analytics', 'healthy']]);
});

test('YouTube: the client in .env is used without asking, half of one is not, and Drive never borrows it', async () => {
  const { svc } = service();
  const was = { ...config.youtubeClient };
  config.youtubeClient.id = 'env-id.apps.googleusercontent.com';
  config.youtubeClient.secret = '';
  await assert.rejects(svc.startAuthorization('youtube_analytics'), /Enter the client ID/);
  config.youtubeClient.secret = 'GOCSPX-from-env';
  assert.equal(new URL(await svc.startAuthorization('youtube_analytics')).searchParams.get('client_id'), 'env-id.apps.googleusercontent.com');
  await assert.rejects(svc.startAuthorization('google_drive'), /Enter the client ID/);
  Object.assign(config.youtubeClient, was);
});

test('callback without the cookie (the browser arriving from Google): reloads once from this site, uses nothing, then refuses', async () => {
  const calls: unknown[] = [];
  const c = new IntegrationsController({ finishAuthorization: async (...a: unknown[]) => (calls.push(a), { ok: true }) } as never);
  const visit = async (q: object, cookie?: string) => {
    const out = { body: '', to: '' };
    const res = { set: () => res, type: () => res, send: (b: string) => void (out.body = b), redirect: (_: number, to: string) => void (out.to = to) };
    await c.callback('youtube_analytics', q, { headers: { cookie } } as never, res as never);
    return out;
  };
  const q = { code: '4/0A"><script>', state: 'abc' };
  const { body } = await visit(q);
  assert.match(body, /content="0;url=\?code=4%2F0A%22%3E%3Cscript%3E&amp;state=abc&amp;again=1"/);
  await assert.rejects(visit({ ...q, again: '1' }), UnauthorizedException);
  assert.equal(calls.length, 0);
  assert.match((await visit({ ...q, again: '1' }, `session=${signSession(config.sessionSecret)}`)).to, /integration=youtube_analytics&status=ok$/);
  assert.equal(calls.length, 1);
});
