// Run: npm test. The last test needs DATABASE_URL (the aistudio_app role) and skips without it.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { WorkspacesRepository } from '../workspaces/workspaces.repository.js';
import { ApprovalsRepository } from './approvals.repository.js';
import { decisionSchema } from './approvals.schema.js';

const parse = (v: unknown) => decisionSchema.safeParse(v);

test('a rejection needs a note, an approval does not', () => {
  assert.equal(parse({ decision: 'approved' }).success, true);
  assert.equal(parse({ decision: 'approved', note: 'Looks good', choice: 'idea-2' }).success, true);
  assert.equal(parse({ decision: 'rejected', note: 'Use the second idea.' }).success, true);

  const bare = parse({ decision: 'rejected' });
  assert.equal(bare.success, false);
  assert.deepEqual(!bare.success && bare.error.issues.map((i) => i.path.join('.')), ['note']);
  assert.equal(parse({ decision: 'rejected', note: '   ' }).success, false); // spaces are not a note
});

test('anything else in the body is rejected', () => {
  assert.equal(parse({ decision: 'maybe' }).success, false);
  assert.equal(parse({ decision: 'approved', runId: 'x' }).success, false);
  assert.equal(parse({}).success, false);
});

test('an approval waits only while its run can still be resumed', { skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is not set' }, async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  const title = `test-${randomUUID()}`;
  const one = async (sql: string, args: unknown[]) => (await pool.query(sql, args)).rows[0].id as string;
  const ws = await one(`insert into workspaces (kind, title) values ('youtube', $1) returning id`, [title]);
  try {
    const p = await one(`insert into pipelines (workspace_id, name, version, definition) values ($1, $2, 1, '{}') returning id`, [ws, title]);
    const run = await one(`insert into runs (pipeline_id, workspace_id, status) values ($1, $2, 'waiting_approval') returning id`, [p, ws]);
    const id = await one(`insert into approvals (run_id, requested_action) values ($1, 'gate_pick_idea') returning id`, [run]);
    const approvals = new ApprovalsRepository(pool);
    const inbox = async () => (await approvals.list({ status: 'pending', workspaceId: ws, limit: 50 })).map((a) => a.id);
    const count = async () => (await new WorkspacesRepository(pool).get(ws))!.pendingApprovals;

    for (const [status, waits] of [['waiting_approval', true], ['cancelled', false], ['failed', false], ['done', false], ['running', true]] as const) {
      await pool.query('update runs set status = $2 where id = $1', [run, status]); // `running` last: a failed run that was retried
      assert.deepEqual(await inbox(), waits ? [id] : [], `inbox while ${status}`);
      assert.equal(await count(), waits ? 1 : 0, `count while ${status}`);
      if (!waits) await assert.rejects(approvals.decide(id, { decision: 'approved' }), { status: 422 }); // the same rule as deciding
    }
    await pool.query(`update runs set status = 'cancelled' where id = $1`, [run]);
    assert.deepEqual((await approvals.list({ workspaceId: ws, limit: 50 })).map((a) => a.id), [id]); // still in the full history
  } finally {
    await pool.query('delete from workspaces where id = $1', [ws]); // takes the pipeline, run and approval with it
    await pool.end();
  }
});
