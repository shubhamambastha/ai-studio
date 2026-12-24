import { MemorySaver } from '@langchain/langgraph';
import { expect, it } from 'vitest';
import { Registry } from '../src/llm/index.js';
import type { Item } from '../src/pipeline.js';
import { Runner } from '../src/runner.js';
import { agent, ai, FakeApi, FakeModel, WS } from './fakes.js';

// As api/src/pipelines/compile.ts saves it.
const items: Item[] = [
  { type: 'load', key: 'load_source', kind: 'script', from: 'source' },
  { type: 'agent', key: 'step_1_writer', agent: 'Writer', inputs: ['input', 'load_source'] },
  { type: 'agent', key: 'step_2_writer', agent: 'Writer', inputs: ['input', 'load_source', 'step_1_writer'] },
  { type: 'gate', key: 'gate_step_2_writer', reviews: 'step_2_writer', reworkTo: 'step_2_writer' },
  { type: 'persistFinal', key: 'persist_final', artifact: 'step_2_writer' },
];

it('runs a pipeline built in the app, from the items in its context', async () => {
  const api = new FakeApi({
    workspaceId: WS, pipeline: { name: 'custom.mine', version: 2, items }, input: { source: 'src' }, budgetUsd: 5, agents: { Writer: agent('Writer') }, memories: [],
  });
  api.artifacts.push({ id: 'src', runId: 'other', kind: 'script', content: { title: 'SOURCE' }, approved: true });
  const model = new FakeModel([ai('first draft'), ai('second draft'), ai('reworked')]);
  const cp = new MemorySaver();
  const make = () => new Runner(api, cp, {}, { creds: () => ({ apiKey: 'k' }), model: model as never, registry: new Registry(), log: () => {} });

  await make().start('run-1');
  expect(api.run()).toMatchObject({ status: 'waiting_approval' });
  expect(JSON.stringify(model.seen[1])).toContain('SOURCE');
  expect(JSON.stringify(model.seen[1])).toContain('first draft'); // a later step reads the earlier output

  await make().resume('run-1', { decision: 'rejected', note: 'Shorter' }); // a new process: the graph is rebuilt from the context
  await make().resume('run-1', { decision: 'approved' });
  expect(api.run().status).toBe('done');
  const made = api.artifacts.filter((a) => a.runId === 'run-1');
  expect(made.map((a) => [a.kind, a.content, a.approved])).toEqual([['text', 'first draft', false], ['text', 'second draft', false], ['text', 'reworked', true]]);
});
