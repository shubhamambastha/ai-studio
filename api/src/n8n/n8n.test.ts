// Run: npm test. The database tests need DATABASE_URL (the aistudio_app role) and skip without it.
// n8n itself is replaced by a stub fetch, so these check the API side only: keys, approval, retries.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { ConflictException } from '@nestjs/common';
import pg from 'pg';

process.env.SESSION_SECRET ??= 's'.repeat(32);
process.env.N8N_WEBHOOK_URL = 'http://n8n.test/webhook';
process.env.N8N_WEBHOOK_SECRET = 'test-secret';
process.env.CLICKUP_LIST_ID = '901000000001';
const { ExternalActionsService } = await import('./external-actions.service.js');
const { N8nService, clickUpKey } = await import('./n8n.service.js');
type Task = import('./n8n.service.js').ClickUpTask;

test('clickUpKey: same batch, same key, whatever the property order. Edited batch, new key', () => {
  const a: Task[] = [{ ref: 'T1', name: 'One', points: 3 }];
  const b: Task[] = [{ points: 3, name: 'One', ref: 'T1' }];
  assert.equal(clickUpKey('r', 's', a), clickUpKey('r', 's', b));
  assert.notEqual(clickUpKey('r', 's', a), clickUpKey('r', 's', [{ ref: 'T1', name: 'One', points: 5 }]));
  assert.notEqual(clickUpKey('r', 's', a), clickUpKey('r2', 's', a));
});

const skip = process.env.DATABASE_URL ? false : 'DATABASE_URL is not set';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const actions = new ExternalActionsService(pool);
const n8n = new N8nService(actions);
const prefix = `test-${randomUUID()}`;
const row = async (key: string) => (await pool.query('select * from external_actions where idempotency_key = $1', [key])).rows[0];

// Stand-in for n8n. `answer` decides each reply, and every call is recorded.
type Call = { path: string; secret: string | null; body: { tasks: Task[]; listId?: string; idempotencyKey?: string } };
const calls: Call[] = [];
let answer: (call: Call) => { status?: number; json?: unknown } = () => ({ json: { ok: true } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const call = { path: new URL(url).pathname.split('/').pop()!, secret: new Headers(init.headers).get('x-webhook-secret'), body: JSON.parse(String(init.body)) as Call['body'] };
  calls.push(call);
  const { status = 200, json = {} } = answer(call);
  return new Response(JSON.stringify(json), { status });
}) as typeof fetch;

after(async () => {
  globalThis.fetch = realFetch;
  if (!skip) await pool.query('delete from external_actions where idempotency_key like $1', [`${prefix}%`]);
  await pool.end();
});

test('notify: a retry with the same key sends once', { skip }, async () => {
  calls.length = 0;
  const key = `${prefix}:notify:1`;
  await n8n.notify(key, { type: 'approval_waiting', title: 'Plan ready', link: 'https://x.test/runs/1' });
  await n8n.notify(key, { type: 'approval_waiting', title: 'Plan ready', link: 'https://x.test/runs/1' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].secret, 'test-secret');
  assert.equal((await row(key)).status, 'succeeded');
});

test('notify: n8n down marks the action failed, and the same key tries again', { skip }, async () => {
  calls.length = 0;
  const key = `${prefix}:notify:2`;
  const note = { type: 'run_failed', title: 'Run failed' };
  answer = () => ({ status: 500 });
  await assert.rejects(n8n.notify(key, note), /answered 500/);
  assert.equal((await row(key)).status, 'failed');
  answer = () => ({ json: { ok: true } });
  await n8n.notify(key, note);
  const r = await row(key);
  assert.equal(r.status, 'succeeded');
  assert.equal(r.attempts, 2);
  assert.equal(calls.length, 2);
});

test('a reused key with different content is refused', { skip }, async () => {
  const key = `${prefix}:notify:3`;
  await n8n.notify(key, { type: 't', title: 'First' });
  await assert.rejects(n8n.notify(key, { type: 't', title: 'Second' }), ConflictException);
});

const batch: Task[] = [
  { ref: 'E1', name: '[EPIC-01] Checkout' },
  { ref: 'T1', name: 'T-001 Cart', parentRef: 'E1' },
  { ref: 'T2', name: 'T-002 Payment', parentRef: 'E1' },
];

test('clickup: waits for approval, then creates once', { skip }, async () => {
  calls.length = 0;
  const key = `${prefix}:clickup:1`;
  answer = (c) => ({ json: { results: c.body.tasks.map((t: Task) => ({ ref: t.ref, ok: true, id: `id-${t.ref}`, url: `https://c.test/${t.ref}` })) } });

  await assert.rejects(n8n.createClickUpTasks(key, batch), /awaiting_approval/);
  assert.equal(calls.length, 0, 'nothing is sent before approval');

  await pool.query(`update external_actions set status = 'approved' where idempotency_key = $1`, [key]);
  const first = await n8n.createClickUpTasks(key, batch);
  assert.equal(first.complete, true);
  assert.deepEqual(first.results.map((r) => r.id), ['id-E1', 'id-T1', 'id-T2']);
  assert.equal(calls[0].body.listId, '901000000001');
  assert.equal(calls[0].body.idempotencyKey, key);

  const again = await n8n.createClickUpTasks(key, batch);
  assert.equal(calls.length, 1, 'the repeat did not call n8n');
  assert.deepEqual(again.results, first.results);
});

test('clickup: a partial failure retries only the failed task, under the real parent', { skip }, async () => {
  calls.length = 0;
  const key = `${prefix}:clickup:2`;
  await n8n.createClickUpTasks(key, batch).catch(() => {}); // creates the row as awaiting_approval
  await pool.query(`update external_actions set status = 'approved' where idempotency_key = $1`, [key]);

  answer = (c) => ({ json: { results: c.body.tasks.map((t: Task) => (t.ref === 'T2' ? { ref: 'T2', ok: false, error: 'rate limited' } : { ref: t.ref, ok: true, id: `id-${t.ref}`, url: 'u' })) } });
  const first = await n8n.createClickUpTasks(key, batch);
  assert.equal(first.complete, false);
  assert.equal((await row(key)).status, 'failed');
  assert.match((await row(key)).last_error, /T2: rate limited/);

  answer = (c) => ({ json: { results: c.body.tasks.map((t: Task) => ({ ref: t.ref, ok: true, id: `id-${t.ref}-retry`, url: 'u' })) } });
  const second = await n8n.createClickUpTasks(key, batch);
  const retryCall = calls[calls.length - 1].body.tasks;
  assert.deepEqual(retryCall.map((t: Task) => t.ref), ['T2'], 'only the failed task is sent again');
  assert.equal(retryCall[0].parentId, 'id-E1', 'attached to the epic that already exists');
  assert.equal(retryCall[0].parentRef, undefined);
  assert.equal(second.complete, true);
  assert.deepEqual(second.results.map((r) => r.id), ['id-E1', 'id-T1', 'id-T2-retry'], 'earlier successes are kept');

  const before = calls.length;
  await n8n.createClickUpTasks(key, batch);
  assert.equal(calls.length, before, 'done: a further repeat sends nothing');
});

test('a second caller is refused while the action is running', { skip }, async () => {
  answer = () => ({ json: { ok: true } });
  const key = `${prefix}:notify:4`;
  await n8n.notify(key, { type: 't', title: 'x' });
  await pool.query(`update external_actions set status = 'running' where idempotency_key = $1`, [key]);
  await assert.rejects(n8n.notify(key, { type: 't', title: 'x' }), /is running/);
});
