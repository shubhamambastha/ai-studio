// Run: npm test. A fake pool stands in for the database, so nothing is written to the append-only audit log.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pool } from 'pg';
import { ExternalActionsService } from './external-actions.service.js';

function fakePool(opts: { auditFails?: boolean } = {}) {
  const audits: unknown[][] = [];
  const pool = {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes('approval_policies')) return { rows: [{ requires_approval: false }] };
      if (sql.includes('insert into external_actions')) return { rows: [] };
      if (sql.includes('request = $2::jsonb as same')) return { rows: [{ id: 'act-1', status: 'pending', response: null, same: true }] };
      if (sql.includes("status = 'running'")) return { rows: [{ response: null }] };
      if (sql.includes('insert into audit_events')) {
        if (opts.auditFails) throw new Error('audit table down');
        audits.push(params);
        return { rows: [] };
      }
      return { rows: [] }; // the outcome updates
    },
  };
  return { service: new ExternalActionsService(pool as unknown as Pool), audits };
}
const ref = { key: 'k1', provider: 'n8n', actionType: 'clickup.create_tasks', workspaceId: 'w1', runId: 'r1' };

test('a completed external action is audited, without the request or the response', async () => {
  const { service, audits } = fakePool();
  await service.run(ref, { secretTitle: 'x' }, async () => ({ response: { id: 1 }, complete: true }));
  assert.equal(audits.length, 1);
  const [actor, action, target, outcome, detail] = audits[0];
  assert.deepEqual([actor, action, target, outcome], ['system', 'external_action.sent', 'act-1', 'succeeded']);
  assert.deepEqual(JSON.parse(detail as string), { provider: 'n8n', actionType: 'clickup.create_tasks', key: 'k1', workspaceId: 'w1', runId: 'r1' });
  assert.equal(String(detail).includes('secretTitle'), false);
});

test('a partial result and a thrown error are audited as failed, and the error still reaches the caller', async () => {
  const partial = fakePool();
  await partial.service.run(ref, {}, async () => ({ response: {}, complete: false, error: 'half done' }));
  assert.equal(partial.audits[0][3], 'failed');

  const thrown = fakePool();
  await assert.rejects(thrown.service.run(ref, {}, async () => { throw new Error('n8n is down'); }), /n8n is down/);
  assert.equal(thrown.audits[0][3], 'failed');
});

test('a failing audit write never changes the outcome of the call', async () => {
  const { service } = fakePool({ auditFails: true });
  const out = await service.run(ref, {}, async () => ({ response: { ok: true }, complete: true }));
  assert.equal(out.complete, true);
  await assert.rejects(fakePool({ auditFails: true }).service.run(ref, {}, async () => { throw new Error('real error'); }), /real error/);
});
