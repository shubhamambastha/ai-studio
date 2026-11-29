// Run: npm test. These need DATABASE_URL (the aistudio_app role) and skip without it. n8n is a stub fetch.
// They cover the worker's ClickUp route end to end on the API side: the approval, the key, and what is sent.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import pg from 'pg';

process.env.SESSION_SECRET ??= 's'.repeat(32);
process.env.N8N_WEBHOOK_URL = 'http://n8n.test/webhook';
process.env.N8N_WEBHOOK_SECRET = 'test-secret';
process.env.CLICKUP_LIST_ID = '901000000001';
const { ExternalActionsService } = await import('./external-actions.service.js');
const { N8nService } = await import('./n8n.service.js');
const { InternalRepository } = await import('../internal/internal.repository.js');
const { IntegrationsService } = await import('../integrations/integrations.service.js');

const skip = process.env.DATABASE_URL ? false : 'DATABASE_URL is not set';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
const n8n = new N8nService(new ExternalActionsService(pool));
const prefix = `test-${randomUUID()}`;
const started = new Date();

const sent: { path: string; body: { tasks?: { ref: string }[] } }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const path = new URL(url).pathname.split('/').pop()!;
  const body = JSON.parse(String(init.body));
  sent.push({ path, body });
  return new Response(JSON.stringify(path === 'clickup-create' ? { results: body.tasks.map((t: { ref: string }) => ({ ref: t.ref, ok: true, id: `id-${t.ref}`, url: `https://c.test/${t.ref}` })) } : { ok: true }));
}) as typeof fetch;

let workspaceId: string, runId: string;
const approval = async (decision: string) =>
  (await pool.query(`insert into approvals (run_id, requested_action, decision) values ($1, 'clickup.create_tasks', $2) returning id`, [runId, decision])).rows[0].id as string;
const tasks = (n = 'a') => [{ ref: `E-${n}`, name: 'Epic' }, { ref: `T-${n}`, name: 'Ticket', parentRef: `E-${n}`, points: 2 }];
const rows = async () => (await pool.query('select status, approval_id from external_actions where run_id = $1', [runId])).rows;

before(async () => {
  if (skip) return;
  workspaceId = (await pool.query(`insert into workspaces (kind, title) values ('product', $1) returning id`, [prefix])).rows[0].id;
  const p = (await pool.query(`insert into pipelines (workspace_id, name, version, definition) values ($1, $2, 1, '{}') returning id`, [workspaceId, prefix])).rows[0].id;
  runId = (await pool.query('insert into runs (pipeline_id, workspace_id) values ($1, $2) returning id', [p, workspaceId])).rows[0].id;
});

after(async () => {
  globalThis.fetch = realFetch;
  if (!skip) {
    await pool.query('delete from external_actions where run_id = $1 or (idempotency_key like $2 and created_at >= $3)', [runId, 'integration:google_drive:%', started]);
    await pool.query('delete from assets where source_ref like $1', [`${prefix}%`]);
    await pool.query('delete from workspaces where id = $1', [workspaceId]); // takes the pipeline, run, approvals and policy with it
  }
  await pool.end();
});

test('clickup route: with approval required and none given it sends nothing and writes nothing', { skip }, async () => {
  sent.length = 0;
  assert.deepEqual(await n8n.createForRun({ runId, tasks: tasks() }), { status: 'needs_approval' });
  assert.equal(sent.length, 0);
  assert.deepEqual(await rows(), []);
});

test('clickup route: an approval that is pending or rejected is refused', { skip }, async () => {
  sent.length = 0;
  await assert.rejects(n8n.createForRun({ runId, tasks: tasks(), approvalId: await approval('pending') }), ForbiddenException);
  await assert.rejects(n8n.createForRun({ runId, tasks: tasks(), approvalId: await approval('rejected') }), ForbiddenException);
  assert.equal(sent.length, 0);
});

test('clickup route: with an approved approval it sends once, and the retry without the id does not ask again or send again', { skip }, async () => {
  sent.length = 0;
  const id = await approval('approved');
  const first = await n8n.createForRun({ runId, tasks: tasks(), approvalId: id });
  assert.equal(first.status, 'done');
  assert.deepEqual(first.status === 'done' && first.results.map((r) => r.id), ['id-E-a', 'id-T-a']);
  assert.equal(sent.length, 1);
  assert.deepEqual((await rows()).map((r) => [r.status, r.approval_id]), [['succeeded', id]]);

  const again = await n8n.createForRun({ runId, tasks: tasks() }); // what the node does when it runs again
  assert.equal(again.status, 'done');
  assert.equal(sent.length, 1, 'n8n was not called a second time');
});

test('clickup route: a different batch is a different key and needs its own approval', { skip }, async () => {
  assert.deepEqual(await n8n.createForRun({ runId, tasks: tasks('b') }), { status: 'needs_approval' });
});

test('clickup route: with approval turned off for the workspace there is no gate', { skip }, async () => {
  await pool.query(`insert into approval_policies (workspace_id, action_type, requires_approval) values ($1, 'clickup.create_tasks', false)`, [workspaceId]);
  sent.length = 0;
  const r = await n8n.createForRun({ runId, tasks: tasks('c') });
  assert.equal(r.status, 'done');
  assert.equal(sent.length, 1);
});

test('assets: the same Drive file version answers with the same id, whatever the retry', { skip }, async () => {
  const repo = new InternalRepository(pool, {} as never);
  const a = { source: 'drive' as const, sourceRef: `${prefix}-file`, storageUri: 'staging/x/clip.mp4', mimeType: 'video/mp4', sizeBytes: 10, sha256: 'a'.repeat(64) };
  const first = await repo.registerAsset(a);
  assert.deepEqual(await repo.registerAsset(a), first);
  assert.notEqual((await repo.registerAsset({ ...a, sha256: 'b'.repeat(64) })).id, first.id); // an edited file is a new asset
  assert.equal((await pool.query('select count(*)::int as n from assets where source_ref = $1', [a.sourceRef])).rows[0].n, 2);
});

test('integration health: one notification per outage, and another for the next one', { skip }, async () => {
  const saved = (await pool.query(`select * from integrations where provider = 'google_drive'`)).rows[0];
  await pool.query(`delete from integrations where provider = 'google_drive'`);
  try {
    const svc = new IntegrationsService(pool, n8n);
    sent.length = 0;
    const notes = () => sent.filter((s) => s.path === 'notify').length;
    await svc.setHealth('google_drive', 'needs_reauth', 'revoked');
    await svc.setHealth('google_drive', 'needs_reauth', 'revoked'); // another job hits the same outage
    assert.equal(notes(), 1);
    await svc.setHealth('google_drive', 'healthy');
    await new Promise((r) => setTimeout(r, 5));
    await svc.setHealth('google_drive', 'needs_reauth', 'revoked again');
    assert.equal(notes(), 2);
    assert.equal((await svc.list()).find((i) => i.id === 'google_drive')?.health, 'needs_reauth');
  } finally {
    await pool.query(`delete from integrations where provider = 'google_drive'`);
    if (saved) await pool.query('insert into integrations (provider, credential_ref, scopes, health, health_reason, health_changed_at, notified_at) values ($1, $2, $3, $4, $5, $6, $7)', [saved.provider, saved.credential_ref, saved.scopes, saved.health, saved.health_reason, saved.health_changed_at, saved.notified_at]);
  }
});
