import { readFileSync } from 'node:fs';
import { MemorySaver } from '@langchain/langgraph';
import { describe, expect, it } from 'vitest';
import { Registry } from '../src/llm/index.js';
import { PIPELINES } from '../src/pipelines/index.js';
import { Runner } from '../src/runner.js';
import { instagram_drafts } from '../src/schemas.js';
import { agent, ai, FakeApi, FakeModel, WS } from './fakes.js';

const seeded = JSON.parse(readFileSync(new URL('../../api/seed/pipelines/instagram-script-to-drafts.json', import.meta.url), 'utf8'));
const drafts = (tag: string) => ({
  captions: [1, 2, 3].map((n) => ({ text: `${tag} caption ${n}`, style: 'story' })),
  hooks: [1, 2, 3, 4, 5].map((n) => ({ text: `${tag} hook ${n}`, style: 'question' })),
  cta: 'Save this for later',
  publishChecklist: ['Check the link in bio'],
});
const reply = (parsed: unknown) => ({ raw: ai('x'), parsed });

function setup(script: { kind?: string; approved?: boolean }, replies: ConstructorParameters<typeof FakeModel>[0]) {
  const api = new FakeApi({
    workspaceId: WS,
    pipeline: { name: seeded.name, version: seeded.version },
    input: { scriptArtifactId: 'yt-script', topic: 'Backups' },
    budgetUsd: 5,
    agents: { Repurposer: agent('Repurposer', { outputSchema: 'instagram_drafts' }) },
    memories: [],
  });
  api.artifacts.push({ id: 'yt-script', runId: 'youtube-run', kind: 'script', content: { title: 'SCRIPT TEXT' }, approved: true, ...script }); // made by another run
  const model = new FakeModel(replies);
  const runner = new Runner(api, new MemorySaver(), PIPELINES, { creds: () => ({ apiKey: 'k' }), model: model as never, registry: new Registry(), retry: { initialInterval: 1 }, log: () => {} });
  return { api, model, runner, made: () => api.artifacts.filter((a) => a.runId === 'run-1') };
}

describe('Instagram drafts from an approved script (FLOWS Flow 2)', () => {
  it('matches the seeded pipeline record', () => {
    expect(PIPELINES[seeded.name].version).toBe(seeded.version);
    expect(PIPELINES[seeded.name].items[0]).toMatchObject({ type: 'load', kind: 'script', from: seeded.inputSchema.required[0] });
  });

  it('writes the drafts from the script, waits at the gate, and approves the artifact', async () => {
    const { api, model, runner, made } = setup({}, [reply(drafts('v1'))]);
    await runner.start('run-1');
    expect(api.run().status).toBe('waiting_approval');
    expect(JSON.stringify(model.seen[0])).toContain('SCRIPT TEXT');
    expect(made()).toMatchObject([{ kind: 'instagram_drafts', approved: false, content: drafts('v1') }]);
    await runner.resume('run-1', { decision: 'approved' });
    expect(api.run().status).toBe('done');
    expect(made().map((a) => a.approved)).toEqual([true]);
  });

  it('a rejection sends the note and the rejected drafts back to the Repurposer, and only the revision is approved', async () => {
    const { api, model, runner, made } = setup({}, [reply(drafts('v1')), reply(drafts('v2'))]);
    await runner.start('run-1');
    await runner.resume('run-1', { decision: 'rejected', note: 'Less hype please' });
    expect(api.run().status).toBe('waiting_approval');
    const second = JSON.stringify(model.seen[1]);
    expect(second).toContain('Less hype please');
    expect(second).toContain('SCRIPT TEXT'); // the script is still there
    expect(second).toContain('v1 caption 1'); // and the rejected drafts, to revise
    expect(second).toContain('not a source of facts');
    expect(JSON.stringify(model.seen[0])).not.toContain('Your last attempt'); // a first try has none
    await runner.resume('run-1', { decision: 'approved' });
    expect(api.run().status).toBe('done');
    expect(made().map((a) => [(a.content as { cta: string; hooks: { text: string }[] }).hooks[0].text, a.approved])).toEqual([['v1 hook 1', false], ['v2 hook 1', true]]);
    expect(api.stepsNamed('repurposer')).toHaveLength(2);
  });

  it('refuses a script that is not approved, or another kind of artifact, before any model call', async () => {
    for (const [script, why] of [[{ approved: false }, /not approved/], [{ kind: 'ideas' }, /must name a script/]] as const) {
      const { api, model, runner, made } = setup(script, [reply(drafts('v1'))]);
      await runner.start('run-1');
      expect(api.run()).toMatchObject({ status: 'failed', error: expect.stringMatching(why) });
      expect(model.calls).toBe(0);
      expect(made()).toHaveLength(0);
    }
  });

  it('the schema holds the limits in docs/output-schemas.md', () => {
    const ok = drafts('v');
    const valid = (over: object) => instagram_drafts.safeParse({ ...ok, ...over }).success;
    const n = (count: number, length = 1) => Array.from({ length: count }, () => ({ text: 'x'.repeat(length), style: 's' }));
    expect([valid({}), valid({ captions: n(5, 2200), hooks: n(10, 150), hashtags: Array(10).fill('#a') })]).toEqual([true, true]);
    for (const over of [{ captions: n(2) }, { captions: n(6) }, { captions: n(3, 2201) }, { hooks: n(4) }, { hooks: n(11) }, { hooks: n(5, 151) }, { cta: 'x'.repeat(151) }, { hashtags: Array(11).fill('#a') }, { publishChecklist: undefined }])
      expect(valid(over), JSON.stringify(over).slice(0, 60)).toBe(false);
  });
});
