// Run: npm test
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

process.env.SESSION_SECRET ??= 'test-only-session-secret-0123456789abcdef'; // config.ts refuses to load without one
const { RunsService } = await import('./runs.service.js');

const { inputSchema } = JSON.parse(readFileSync(new URL('../../seed/pipelines/instagram-script-to-drafts.json', import.meta.url), 'utf8'));
const ID = '7d0c2a7e-1f3b-4c5d-9e8f-0a1b2c3d4e5f';

/** The service on fakes, with one artifact (or none) in the database. */
function setup(artifact?: { kind: string; approved: boolean; title: string | null }) {
  const inserted: { input: unknown }[] = [];
  const jobs: string[] = [];
  const service = new RunsService(
    { artifact: async () => artifact, insert: async (r: { input: unknown }) => void inserted.push(r), get: async (id: string) => ({ id }) } as never,
    { get: async () => ({ id: 'p1', workspaceId: 'w1', inputSchema }) } as never,
    { snapshot: async () => ({}) } as never,
    { add: async (name: string) => void jobs.push(name) } as never,
  );
  return { inserted, jobs, start: () => service.start({ pipelineId: 'p1', input: { scriptArtifactId: ID } }) };
}

test('a run starts from an approved script, and is named after it', async () => {
  const t = setup({ kind: 'script', approved: true, title: 'The 3-2-1 rule' });
  await t.start();
  assert.deepEqual(t.inserted.map((r) => r.input), [{ topic: 'The 3-2-1 rule', scriptArtifactId: ID }]);
  assert.deepEqual(t.jobs, ['start']);
});

test('an unapproved script, another kind of artifact and a missing one start nothing', async () => {
  for (const [artifact, why] of [
    [{ kind: 'script', approved: false, title: 'T' }, 'This script is not approved yet.'],
    [{ kind: 'prd', approved: true, title: null }, 'No such script.'],
    [undefined, 'No such script.'],
  ] as const) {
    const t = setup(artifact);
    await assert.rejects(t.start(), (e: { getResponse(): unknown }) => {
      assert.deepEqual(e.getResponse(), { code: 'RUN_INPUT_INVALID', message: why, fields: { 'input.scriptArtifactId': why } });
      return true;
    });
    assert.deepEqual([t.inserted, t.jobs], [[], []]);
  }
});
