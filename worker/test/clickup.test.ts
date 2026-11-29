import { MemorySaver } from '@langchain/langgraph';
import { describe, expect, it } from 'vitest';
import { HttpApi } from '../src/api.js';
import { ticketsToTasks } from '../src/clickup.js';
import { Registry } from '../src/llm/index.js';
import type { PipelineDef } from '../src/pipeline.js';
import { product } from '../src/pipelines/product.js';
import { Runner } from '../src/runner.js';
import { agent, ai, FakeApi, FakeModel, WS } from './fakes.js';

const story = (id: string, points: number | null) => ({ id, asA: 'a', iWant: 'b', soThat: 'c', acceptance: ['x', 'y'], requirementIds: [], estimatePoints: points });
const stories = {
  epics: [
    { id: 'EPIC-01', title: 'Backups', goal: 'Nightly backups work', stories: [story('US-001', 3)] },
    { id: 'EPIC-02', title: 'Alerts', goal: 'I hear about failures', stories: [story('US-002', null)] },
    { id: 'EPIC-03', title: 'Unused', goal: 'No ticket points here', stories: [story('US-003', 1)] },
  ],
};
const ticket = (id: string, epicId: string, o: object = {}) => ({ id, epicId, title: `Ticket ${id} title`, type: 'task', description: `Do ${id}`, storyIds: ['US-001'], dependsOn: [], estimatePoints: 2, ...o });
const batch = { tickets: [ticket('T-001', 'EPIC-01', { labels: ['backend'] }), ticket('T-002', 'EPIC-01', { type: 'bug', dependsOn: ['T-001'], estimatePoints: null }), ticket('T-003', 'EPIC-02')] };

describe('ticketsToTasks', () => {
  it('makes a parent for each epic that has tickets, then a child for each ticket', () => {
    const t = ticketsToTasks(batch, stories);
    expect(t.map((x) => x.ref)).toEqual(['EPIC-01', 'EPIC-02', 'T-001', 'T-002', 'T-003']); // parents first; EPIC-03 has no tickets
    expect(t[0]).toMatchObject({ name: 'EPIC-01 Backups', description: 'Nightly backups work' });
    expect(t[0].parentRef).toBeUndefined();
    expect(t[2]).toMatchObject({ name: 'T-001 Ticket T-001 title', parentRef: 'EPIC-01', points: 2, tags: ['backend'] });
    expect(t[3]).toMatchObject({ points: null, tags: ['bug'] });
    expect(t[3].description).toContain('Depends on: T-001');
    expect(t[2].description).toContain('Stories: US-001');
  });
  it('refuses a plan whose ticket names an unknown epic, and one that is not valid', () => {
    expect(() => ticketsToTasks({ tickets: [ticket('T-001', 'EPIC-09')] }, stories)).toThrow(/EPIC-09/);
    expect(() => ticketsToTasks({ tickets: [] }, stories)).toThrow(/not valid/);
    expect(() => ticketsToTasks(batch, { epics: [] })).toThrow(/not valid/);
  });
});

// A short pipeline with the same last steps as the product one: two structured agents, the plan gate, the ClickUp step, persist.
const def: PipelineDef = {
  name: 'tickets',
  version: 1,
  items: [
    { type: 'agent', key: 'story_writer', agent: 'Story Writer', kind: 'user_stories', inputs: ['input'] },
    { type: 'agent', key: 'ticket_planner', agent: 'Ticket Planner', kind: 'ticket_batch', inputs: ['story_writer'] },
    { type: 'gate', key: 'gate_tickets', reviews: 'ticket_planner', reworkTo: 'ticket_planner' },
    { type: 'actClickUp', key: 'act_clickup', tickets: 'ticket_planner', stories: 'story_writer' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'ticket_planner' },
  ],
};

function setup() {
  const api = new FakeApi({
    workspaceId: WS,
    pipeline: { name: def.name, version: 1 },
    input: { idea: 'x' },
    budgetUsd: 5,
    memories: [],
    agents: { 'Story Writer': agent('Story Writer', { outputSchema: 'user_stories' }), 'Ticket Planner': agent('Ticket Planner', { outputSchema: 'ticket_batch' }) },
  });
  const model = new FakeModel([{ raw: ai('s'), parsed: stories }, { raw: ai('t'), parsed: batch }]);
  const runner = new Runner(api, new MemorySaver(), { [def.name]: def }, { creds: () => ({ apiKey: 'k' }), model: model as never, registry: new Registry(), retry: { initialInterval: 1, maxAttempts: 3 }, log: () => {} });
  return { api, runner };
}
const approve = { decision: 'approved' as const };

describe('the ClickUp step', () => {
  it('shows the exact task list for approval, creates nothing before it, and creates each task once after', async () => {
    const { api, runner } = setup();
    await runner.start('run-1');
    await runner.resume('run-1', approve); // the plan gate
    expect(api.run().status).toBe('waiting_approval');
    expect(api.clickup.created).toEqual([]);
    const ap = api.approvals.get('run-1:act_clickup')!;
    expect(ap.action).toBe('clickup.create_tasks');
    expect(ap.preview).toMatchObject({ epics: 2, tickets: 3, tasks: expect.arrayContaining([expect.objectContaining({ ref: 'T-001', parentRef: 'EPIC-01', points: 2 })]) });

    await runner.resume('run-1', approve);
    expect(api.run().status).toBe('done');
    expect(api.clickup.created).toEqual(['EPIC-01', 'EPIC-02', 'T-001', 'T-002', 'T-003']);
    expect(api.clickup.approvedBy).toEqual([ap.id]);
    const result = api.artifacts.find((a) => a.kind === 'clickup_result')!;
    expect(result.content).toMatchObject({ listId: 'list-1', created: expect.arrayContaining([{ ref: 'T-001', id: 'cu-T-001', url: 'https://clickup.test/t/T-001' }]) });
    expect(api.stepsNamed('act_clickup')[0]).toMatchObject({ status: 'done' });
    expect(api.artifacts.find((a) => a.kind === 'ticket_batch')!.approved).toBe(true);
  });

  it('with approval turned off in settings there is no second gate', async () => {
    const { api, runner } = setup();
    api.clickup.needsApproval = false;
    await runner.start('run-1');
    await runner.resume('run-1', approve);
    expect(api.run().status).toBe('done');
    expect(api.approvals.has('run-1:act_clickup')).toBe(false);
    expect(api.clickup.created).toHaveLength(5);
  });

  it('declining the send creates nothing, skips the step, and still finishes the run', async () => {
    const { api, runner } = setup();
    await runner.start('run-1');
    await runner.resume('run-1', approve);
    await runner.resume('run-1', { decision: 'rejected', note: 'not yet' });
    expect(api.clickup.created).toEqual([]);
    expect(api.stepsNamed('act_clickup')[0]).toMatchObject({ status: 'skipped' });
    expect(api.run().status).toBe('done');
    expect(api.artifacts.some((a) => a.kind === 'clickup_result')).toBe(false);
  });

  it('retries only what failed, and does not ask for approval again', async () => {
    const { api, runner } = setup();
    api.clickup.failRefs.add('T-002');
    await runner.start('run-1');
    await runner.resume('run-1', approve);
    setTimeout(() => api.clickup.failRefs.clear(), 0); // ClickUp recovers while the node retries
    await runner.resume('run-1', approve);
    expect(api.run().status).toBe('done');
    expect(api.clickup.created.filter((r) => r === 'T-002')).toHaveLength(1);
    expect(api.clickup.created).toHaveLength(5);
    expect(api.approvals.size).toBe(2); // the plan gate and the send, not a third
    expect(api.stepsNamed('act_clickup')[0]).toMatchObject({ status: 'done' });
  });

  it('fails the run with the reason when ClickUp keeps failing, and records it on the step', async () => {
    const { api, runner } = setup();
    api.clickup.failRefs.add('T-003');
    await runner.start('run-1');
    await runner.resume('run-1', approve);
    await runner.resume('run-1', approve);
    expect(api.run()).toMatchObject({ status: 'failed', error: expect.stringMatching(/1 of 5 tasks failed/) });
    expect(api.stepsNamed('act_clickup')[0]).toMatchObject({ status: 'failed', attempts: 3 });
    expect(api.artifacts.some((a) => a.kind === 'clickup_result')).toBe(false);
  });

  it('a setup problem fails the run with the API\'s reason', async () => {
    const { api, runner } = setup();
    api.clickup.error = 'POST /internal/clickup/tasks -> 422: CLICKUP_LIST_ID is not set';
    await runner.start('run-1');
    await runner.resume('run-1', approve);
    expect(api.run()).toMatchObject({ status: 'failed', error: expect.stringContaining('CLICKUP_LIST_ID is not set') });
  });

  it('is the product pipeline\'s step after the ticket gate and before persist', () => {
    expect(product.items.map((i) => i.key).slice(-3)).toEqual(['gate_tickets', 'act_clickup', 'persist_final']);
  });
});

describe('internal client', () => {
  it('puts the API\'s reason in a 4xx error and does not retry it', async () => {
    let n = 0;
    const api = new HttpApi('http://api', 't', { backoffMs: 1, fetch: (async () => (++n, new Response(JSON.stringify({ message: 'CLICKUP_LIST_ID is not set' }), { status: 422 }))) as never });
    await expect(api.createClickUpTasks({ runId: 'r', tasks: [] })).rejects.toThrow('POST /internal/clickup/tasks -> 422: CLICKUP_LIST_ID is not set');
    expect(n).toBe(1);
  });
});
