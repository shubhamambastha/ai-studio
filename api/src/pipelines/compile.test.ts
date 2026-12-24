// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artifactFields, parseRunInput } from '../runs/input.js';
import { agentIssues, compile } from './compile.js';
import { createPipelineSchema } from './pipelines.schema.js';

const text = (label: string, required = true) => ({ label, kind: 'text' as const, required });
const built = (p: Parameters<typeof compile>[0]) => {
  const c = compile(p);
  assert.ok(c.ok);
  return c;
};

test('steps run in order, read everything before them, and the last one always waits for the owner', () => {
  const { items } = built({
    inputs: [text('Topic'), { label: 'Script', kind: 'artifact', required: true, artifactKind: 'script' }],
    steps: [{ agent: 'Idea Researcher', approve: true }, { agent: 'Writer', approve: false }, { agent: 'Writer', approve: false }],
  });
  assert.deepEqual(items, [
    { type: 'load', key: 'load_script', kind: 'script', from: 'script' },
    { type: 'agent', key: 'step_1_idea_researcher', agent: 'Idea Researcher', inputs: ['input', 'load_script'] },
    { type: 'gate', key: 'gate_step_1_idea_researcher', reviews: 'step_1_idea_researcher', reworkTo: 'step_1_idea_researcher' },
    { type: 'agent', key: 'step_2_writer', agent: 'Writer', inputs: ['input', 'load_script', 'step_1_idea_researcher'] },
    { type: 'agent', key: 'step_3_writer', agent: 'Writer', inputs: ['input', 'load_script', 'step_1_idea_researcher', 'step_2_writer'] },
    { type: 'gate', key: 'gate_step_3_writer', reviews: 'step_3_writer', reworkTo: 'step_3_writer' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'step_3_writer' },
  ]);
});

test('the start form schema is one the run input check accepts', () => {
  const { inputSchema } = built({
    inputs: [text('Topic'), text('Budget', false), { label: 'Links', kind: 'list', required: false }, { label: 'Minutes', kind: 'number', required: true },
      { label: 'Source', kind: 'artifact', required: false, artifactKind: 'text' }, text('कुछ', false)],
    steps: [{ agent: 'A', approve: false }],
  });
  const ID = '7d0c2a7e-1f3b-4c5d-9e8f-0a1b2c3d4e5f';
  assert.deepEqual(artifactFields(inputSchema), [{ name: 'source', kind: 'text' }]);
  assert.equal(parseRunInput(inputSchema, { topic: 'x', budget_input: 'y', links: ['a'], minutes: 2.5, source: ID, field_6: 'z' }).ok, true);
  assert.equal(parseRunInput(inputSchema, { topic: 'x', minutes: 1 }).ok, false); // an artifact is always required
  assert.equal(parseRunInput(inputSchema, { topic: 'x', minutes: 1, source: ID, extra: 1 }).ok, false);
});

test('two fields with the same key are refused', () => {
  const c = compile({ inputs: [text('My topic'), text('my-topic')], steps: [{ agent: 'A', approve: false }] });
  assert.deepEqual(c, { ok: false, issues: [{ path: ['inputs', 1, 'label'], message: 'Another field has this name' }] });
});

test('a missing agent and one whose output cannot be produced are named by step', () => {
  const steps = [{ agent: 'Writer', approve: false }, { agent: 'Gone', approve: false }, { agent: 'Shots', approve: false }, { agent: 'constructor', approve: false }];
  assert.deepEqual(agentIssues(steps, { Writer: {}, Shots: { outputSchema: 'shot_list' } }).map((i) => i.path[1]), [1, 2, 3]);
});

test('the body needs a field, a step, and a kind for an artifact field', () => {
  const ok = { workspaceId: '7d0c2a7e-1f3b-4c5d-9e8f-0a1b2c3d4e5f', title: 'T', inputs: [{ label: 'A', kind: 'text' }], steps: [{ agent: 'W' }] };
  assert.equal(createPipelineSchema.safeParse(ok).success, true);
  for (const bad of [{ inputs: [] }, { steps: [] }, { title: ' ' }, { inputs: [{ label: 'A', kind: 'artifact' }] }, { items: [] }]) {
    assert.equal(createPipelineSchema.safeParse({ ...ok, ...bad }).success, false, JSON.stringify(bad));
  }
});
