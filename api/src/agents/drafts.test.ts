// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ModelRegistry } from './registry.js';

process.env.SESSION_SECRET ??= 's'.repeat(32);
const { config } = await import('../config.js');
const { AgentDraftsController } = await import('./drafts.controller.js');

const body = { workspaceId: 'w1', description: 'Writes hooks for an idea' };
function setup(context: unknown, job?: object) {
  const added: { data: Record<string, unknown>; opts: { jobId: string } }[] = [];
  const queue = { add: async (_: string, data: never, opts: never) => void added.push({ data, opts }), getJob: async () => job };
  return { c: new AgentDraftsController({ draftContext: async () => context } as never, queue as never), added };
}
const code = (c: string) => (e: unknown) => (e as { getResponse(): { code: string } }).getResponse().code === c;

test('a draft is queued with the sidebar model, or the first one listed', async () => {
  (config.configuredProviders as Set<string>).add('openrouter');
  for (const [model, want] of [['x/y', 'x/y'], [null, new ModelRegistry().list('openrouter')[0].model]]) {
    const { c, added } = setup({ workspace: 'YouTube', takenNames: ['A'], model });
    const { id } = await c.start(body);
    assert.equal(added[0].opts.jobId, id);
    assert.deepEqual(added[0].data, { workspace: 'YouTube', takenNames: ['A'], model: want, description: body.description });
  }
  await assert.rejects(setup(null).c.start(body), code('WORKSPACE_NOT_FOUND'));
  (config.configuredProviders as Set<string>).delete('openrouter');
  await assert.rejects(setup({}).c.start(body), code('AGENT_PROVIDER_NOT_CONFIGURED'));
});

test('reading a draft: pending, done with its model, failed with the reason, or gone', async () => {
  const read = (state: string, more = {}) => setup(null, { getState: async () => state, data: { model: 'x/y' }, ...more }).c.get('d1');
  assert.deepEqual(await read('active'), { status: 'pending' });
  assert.deepEqual(await read('completed', { returnvalue: { name: 'N' } }), { status: 'done', draft: { name: 'N', provider: 'openrouter', model: 'x/y' } });
  assert.deepEqual(await read('failed', { failedReason: 'why' }), { status: 'failed', error: 'why' });
  await assert.rejects(setup(null).c.get('d1'), /Draft not found/);
});
