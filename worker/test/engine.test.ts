import { spawnSync } from 'node:child_process';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { describe, expect, it } from 'vitest';
import { buildAgentGraph, runAgent } from '../src/agent.js';
import { HttpApi } from '../src/api.js';
import { Registry } from '../src/llm/index.js';
import { selectMemories } from '../src/memory.js';
import type { PipelineDef } from '../src/pipeline.js';
import { redisConnection } from '../src/queue.js';
import { Runner } from '../src/runner.js';
import { brief, briefFromInput, stack_options, ticket_batch } from '../src/schemas.js';
import { redactInput } from '../src/tools.js';
import { FatalError, type AgentConfig, type MemoryItem } from '../src/types.js';
import { agent, ai, FakeApi, FakeModel, memory, WS } from './fakes.js';

const one: PipelineDef = {
  name: 'one',
  version: 1,
  items: [
    { type: 'agent', key: 'write', agent: 'Writer', kind: 'note', inputs: ['input'] },
    { type: 'gate', key: 'gate_note', reviews: 'write', reworkTo: 'write' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'write' },
  ],
};
const two: PipelineDef = {
  name: 'two',
  version: 1,
  items: [
    { type: 'agent', key: 'first', agent: 'Writer', kind: 'note', inputs: ['input'] },
    { type: 'agent', key: 'second', agent: 'Writer', kind: 'note', inputs: ['first'] },
    { type: 'gate', key: 'gate_note', reviews: 'second', reworkTo: 'second' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'second' },
  ],
};

function setup(def: PipelineDef, script: ConstructorParameters<typeof FakeModel>[0], o: { agent?: Partial<AgentConfig>; budgetUsd?: number; memories?: MemoryItem[]; cp?: MemorySaver } = {}) {
  const api = new FakeApi({
    workspaceId: WS,
    pipeline: { name: def.name, version: def.version },
    input: { topic: 'cats' },
    budgetUsd: o.budgetUsd ?? 5,
    agents: { Writer: agent('Writer', o.agent) },
    memories: o.memories ?? [],
  });
  const model = new FakeModel(script);
  const cp = o.cp ?? new MemorySaver();
  const make = (m: FakeModel) =>
    new Runner(api, cp, { [def.name]: def }, { creds: () => ({ apiKey: 'k' }), model: m as never, registry: new Registry(), retry: { initialInterval: 1, maxAttempts: 3 }, log: () => {} });
  return { api, model, cp, runner: make(model), make };
}

const approve = { decision: 'approved' as const };
const reject = (note: string) => ({ decision: 'rejected' as const, note });

describe('step 4: the graph builder is generic', () => {
  const deps = { tools: [], creds: { apiKey: 'k' }, sink: () => {}, onToolCall: () => {}, checkCancel: async () => {} };
  it('two configurations give two different graphs from the same code', () => {
    const plain = buildAgentGraph(agent('Plain'), deps);
    const rich = buildAgentGraph(agent('Rich', { outputSchema: 'brief', allowedTools: ['memory_read'] }), {
      ...deps,
      tools: [{ name: 'memory_read' } as never],
    });
    const names = (g: typeof plain) => Object.keys(g.getGraph().nodes).filter((n) => !n.startsWith('__')).sort();
    expect(names(plain)).toEqual(['agent', 'check', 'tools']); // no schema: no structure node
    expect(names(rich)).toEqual(['agent', 'check', 'structure', 'tools']);
  });
  it('an unknown output schema fails before any model call', () => {
    expect(() => buildAgentGraph(agent('Bad', { outputSchema: 'nope' }), deps)).toThrow(FatalError);
  });
});

describe('step 5: agent loop with a tool', () => {
  it('runs the tool, records one tool call, and the model gets the result', async () => {
    const api = new FakeApi({ workspaceId: WS, pipeline: { name: 'x', version: 1 }, input: {}, budgetUsd: 5, agents: {}, memories: [] });
    const model = new FakeModel([ai('', 1000, 100, [{ id: 'c1', name: 'memory_read', args: { query: 'tone', apiKey: 'sk-secret' } }]), ai('Done.')]);
    const { makeTools } = await import('../src/tools.js');
    const { tools } = makeTools(['memory_read'], { api, runId: 'run-1', workspaceId: WS, memories: [memory('m1', WS, 'brand', 'Brand tone: dry and short')], artifactIds: [] });
    const recorded: unknown[] = [];
    const res = await runAgent(agent('A', { allowedTools: ['memory_read'] }), {
      tools, creds: { apiKey: 'k' }, sink: () => {}, onToolCall: (r) => void recorded.push(r), checkCancel: async () => {}, model: model as never, registry: new Registry(),
    }, [new SystemMessage('s'), new HumanMessage('go')]);
    expect(res.output).toBe('Done.');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ toolName: 'memory_read', status: 'ok', inputRedacted: { query: 'tone', apiKey: '[redacted]' } });
    expect((recorded[0] as { outputSummary: string }).outputSummary).toContain('dry and short');
    expect((recorded[0] as { durationMs: number }).durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(model.seen[1])).toContain('dry and short'); // the model got the result
  });
  it('a tool not on the allowlist is not available to the model', async () => {
    const { makeTools } = await import('../src/tools.js');
    const api = new FakeApi({ workspaceId: WS, pipeline: { name: 'x', version: 1 }, input: {}, budgetUsd: 5, agents: {}, memories: [] });
    const r = makeTools(['web_search'], { api, runId: 'run-1', workspaceId: WS, memories: [], artifactIds: [] });
    expect(r.tools).toHaveLength(0);
    expect(r.unavailable).toEqual(['web_search']);
  });
  it('stops at the turn limit: structured agents answer from what they have, others fail', async () => {
    const call = ai('', 100, 10, [{ id: 'c', name: 'memory_read', args: { query: 'x' } }]);
    const mk = (cfg: Partial<AgentConfig>, script: ConstructorParameters<typeof FakeModel>[0]) => {
      const api = new FakeApi({ workspaceId: WS, pipeline: { name: 'x', version: 1 }, input: {}, budgetUsd: 5, agents: {}, memories: [] });
      return import('../src/tools.js').then(({ makeTools }) =>
        runAgent(agent('L', { maxTurns: 2, allowedTools: ['memory_read'], ...cfg }), {
          tools: makeTools(['memory_read'], { api, runId: 'run-1', workspaceId: WS, memories: [], artifactIds: [] }).tools,
          creds: { apiKey: 'k' }, sink: () => {}, onToolCall: () => {}, checkCancel: async () => {},
          model: new FakeModel(script) as never, registry: new Registry(),
        }, [new HumanMessage('go')]),
      );
    };
    await expect(mk({}, [call, call])).rejects.toThrow(/turn limit/);
    const parsed = { name: 'n', problem: 'p', targetUsers: [{ persona: 'a', need: 'b' }], constraints: [], assumptions: [], openQuestions: [] };
    const ok = await mk({ outputSchema: 'brief' }, [call, call, { raw: ai('x'), parsed }]);
    expect(ok.output).toEqual(parsed);
  });
  it('redacts secret-looking keys and long strings from tool input', () => {
    expect(redactInput({ token: 'abc', nested: { password: 'p', q: 'ok' }, long: 'x'.repeat(600) })).toEqual({
      token: '[redacted]', nested: { password: '[redacted]', q: 'ok' }, long: 'x'.repeat(500) + '…',
    });
  });
});

describe('steps 7 and 8: gates, resume and rework', () => {
  it('pauses at the gate, resumes on approve, and approves the final artifact', async () => {
    const { api, runner, model } = setup(one, [ai('draft')]);
    await runner.start('run-1');
    expect(api.run().status).toBe('waiting_approval');
    expect(api.approvals.size).toBe(1);
    expect([...api.approvals.values()][0].stepId).toBe(api.stepsNamed('write')[0].id); // the gate names the step it reviews
    expect(api.artifacts[0].approved).toBe(false);

    await runner.resume('run-1', approve);
    expect(api.run().status).toBe('done');
    expect(api.artifacts[0].approved).toBe(true);
    expect(model.calls).toBe(1); // the resume did not rerun the step
    expect(api.stepsNamed('write')).toHaveLength(1);
  });

  it('one reject reworks the step with the reviewer note, and opens a new approval', async () => {
    const { api, runner, model } = setup(one, [ai('v1'), ai('v2')]);
    await runner.start('run-1');
    await runner.resume('run-1', reject('make it shorter'));
    expect(api.run().status).toBe('waiting_approval');
    expect(JSON.stringify(model.seen[1])).toContain('make it shorter');
    expect(JSON.stringify(model.seen[1])).not.toContain('v1'); // the rejected output is not handed back
    expect([...api.approvals.keys()]).toEqual(['run-1:gate_note:0', 'run-1:gate_note:1']);
    expect(api.steps.map((s) => s.position)).toEqual([0, 1]);

    await runner.resume('run-1', approve);
    expect(api.run().status).toBe('done');
    expect(api.artifacts.map((a) => a.approved)).toEqual([false, true]); // only the latest
  });

  it('after two reworks a third reject forces a choice: approve the latest or cancel', async () => {
    for (const [answer, final, approved] of [[approve, 'done', true], [reject('no'), 'cancelled', false]] as const) {
      const { api, runner, model } = setup(one, [ai('v1'), ai('v2'), ai('v3')]);
      await runner.start('run-1');
      await runner.resume('run-1', reject('1'));
      await runner.resume('run-1', reject('2'));
      await runner.resume('run-1', reject('3')); // third reject: no more reworks
      expect(api.run().status).toBe('waiting_approval');
      expect(api.approvals.has('run-1:gate_note:forced')).toBe(true);
      expect(model.calls).toBe(3); // no fourth attempt

      await runner.resume('run-1', answer);
      expect(api.run().status).toBe(final);
      expect(api.artifacts[2].approved).toBe(approved);
    }
  });

  it('the owner’s choice at a gate reaches the next step', async () => {
    const def: PipelineDef = { name: 'pick', version: 1, items: [
      { type: 'agent', key: 'ideas', agent: 'Writer', kind: 'note', inputs: ['input'] },
      { type: 'gate', key: 'gate_pick', reviews: 'ideas', reworkTo: 'ideas' },
      { type: 'agent', key: 'research', agent: 'Writer', kind: 'note', inputs: ['ideas'] },
    ] };
    const { runner, model } = setup(def, [ai('ideas'), ai('research')]);
    await runner.start('run-1');
    await runner.resume('run-1', { decision: 'approved', choice: 'idea-3' });
    expect(JSON.stringify(model.seen[1])).toContain('idea-3');
  });
});

describe('step 9: budget', () => {
  it('stops at the step whose worst case does not fit, before any model request', async () => {
    // Each call costs 0.007 here, and its worst case is about 0.01. 0.012 fits the first call only.
    const { api, runner, model } = setup(two, [ai('a'), ai('b')], { budgetUsd: 0.012 });
    await runner.start('run-1');
    expect(api.run()).toMatchObject({ status: 'failed', reason: 'budget' });
    expect(model.calls).toBe(1);
    expect(api.stepsNamed('first')[0].status).toBe('done');
    expect(api.stepsNamed('second')[0]).toMatchObject({ status: 'failed', attempts: 1 }); // a budget refusal is not retried
    expect(api.events.map((e) => e.type)).toContain('run.failed');
  });
  it('the run totals match the model call records', async () => {
    const { api, runner } = setup(two, [ai('a'), ai('b')], { budgetUsd: 0.012 });
    await runner.start('run-1');
    const stepCost = api.steps.reduce((n, s) => n + (s.costUsd ?? 0), 0);
    expect(stepCost).toBeCloseTo(api.spentUsd, 10);
    expect(api.modelCalls.every((c) => c.runId === 'run-1' && c.stepId)).toBe(true);
  });
});

describe('step 10: cancel', () => {
  it('a cancel during a step stops the run before the next node', async () => {
    const { api, runner, model } = setup(two, [ai('a'), ai('b')]);
    model.onCall = () => { api.run().cancelRequested = true; }; // the API sets the flag while the first model call runs
    await runner.start('run-1');
    expect(api.run().status).toBe('cancelled');
    expect(model.calls).toBe(1);
    expect(api.stepsNamed('second')).toHaveLength(0);
  });
  it('a cancel inside the tool loop stops before the next model call', async () => {
    const call = ai('', 100, 10, [{ id: 'c', name: 'memory_read', args: { query: 'x' } }]);
    const { api, runner, model } = setup(one, [call, ai('never')], { agent: { allowedTools: ['memory_read'] } });
    model.onCall = () => { api.run().cancelRequested = true; };
    await runner.start('run-1');
    expect(api.run().status).toBe('cancelled');
    expect(model.calls).toBe(1);
  });
  it('a cancel job for a run waiting at a gate cancels it, and a late resume cannot restart it', async () => {
    const { api, runner, model } = setup(one, [ai('draft')]);
    await runner.start('run-1');
    api.run().cancelRequested = true; // what the API does with POST /runs/:id/cancel
    await runner.cancel('run-1');
    expect(api.run().status).toBe('cancelled');
    await runner.resume('run-1', approve);
    expect(api.run().status).toBe('cancelled');
    expect(api.artifacts[0].approved).toBe(false);
    expect(model.calls).toBe(1);
  });
});

describe('step 11: retry policy', () => {
  it('a forced error retries 3 times, the step records the count, and the run fails', async () => {
    const { api, runner, model } = setup(one, [ai('a'), ai('b'), ai('c'), ai('d')]);
    api.onSaveArtifact = () => { throw new Error('db down'); };
    await runner.start('run-1');
    expect(model.calls).toBe(3);
    expect(api.stepsNamed('write')[0]).toMatchObject({ status: 'failed', attempts: 3, error: 'db down' });
    expect(api.run()).toMatchObject({ status: 'failed', reason: 'error', error: 'db down' });
  });
  it('a step that recovers on the third try is recorded as done with attempts 3', async () => {
    const { api, runner } = setup(one, [ai('a'), ai('b'), ai('c')]);
    let n = 0;
    api.onSaveArtifact = () => { if (++n < 3) throw new Error('flaky'); };
    await runner.start('run-1');
    expect(api.stepsNamed('write')[0]).toMatchObject({ status: 'done', attempts: 3 });
    expect(api.run().status).toBe('waiting_approval');
  });
  it('a provider auth error is not retried by the node: the model layer already decided', async () => {
    const { api, runner, model } = setup(one, [Object.assign(new Error('bad key'), { status: 401 })]);
    await runner.start('run-1');
    expect(model.calls).toBe(1);
    expect(api.stepsNamed('write')[0]).toMatchObject({ status: 'failed', attempts: 1 });
    expect(api.run().status).toBe('failed');
  });
});

describe('step 12: execution events', () => {
  it('come out in order across a run', async () => {
    const { api, runner } = setup(one, [ai('draft')]);
    await runner.start('run-1');
    await runner.resume('run-1', approve);
    expect(api.events.map((e) => e.type)).toEqual([
      'run.status_changed', // running
      'step.started',
      'model.turn',
      'artifact.created',
      'step.finished',
      'approval.opened',
      'run.status_changed', // waiting_approval
      'approval.decided', // the resume job
      'run.status_changed', // running
      'run.status_changed', // done
    ]);
  });
  it('a failing event endpoint never fails the run', async () => {
    const { api, runner } = setup(one, [ai('draft')]);
    api.failEventPosts = true;
    await runner.start('run-1');
    expect(api.run().status).toBe('waiting_approval');
  });
});

describe('step 13: crash recovery', () => {
  it('a restarted worker continues from the checkpoint without rerunning finished steps', async () => {
    const { api, runner, model, make } = setup(two, [ai('a'), new Error('x')]);
    await runner.start('run-1'); // the "crash": step two fails, the checkpoint holds step one
    expect(api.run().status).toBe('failed');
    expect(model.calls).toBe(2);

    api.run().status = 'running'; // what the API still says after a hard kill
    const restarted = new FakeModel([ai('b')]); // a new process: new runner, same Postgres checkpoints
    const again = make(restarted);
    expect(await again.recover()).toEqual(['run-1']);
    expect(restarted.calls).toBe(1); // only step two ran
    expect(api.stepsNamed('first')).toHaveLength(1);
    expect(api.stepsNamed('second')[0]).toMatchObject({ status: 'done' }); // same step row, reused
    expect(api.run().status).toBe('waiting_approval');
  });
});

describe('step 13: a start job delivered twice', () => {
  it('continues the thread instead of running the first step again', async () => {
    const { api, runner, model } = setup(one, [ai('draft')]);
    await runner.start('run-1');
    await runner.start('run-1'); // the queue re-delivers a job a dead worker was holding
    expect(model.calls).toBe(1);
    expect(api.stepsNamed('write')).toHaveLength(1);
    expect(api.run().status).toBe('waiting_approval');
  });
});

describe('step 13: a resume job delivered twice', () => {
  it('a decision for a gate that was already answered cannot answer the next gate', async () => {
    const { api, runner } = setup(one, [ai('v1'), ai('v2')]);
    await runner.start('run-1');
    await runner.resume('run-1', reject('shorter'), 'appr-1'); // answers gate 0, reworks, opens appr-2
    expect(api.approvals.has('run-1:gate_note:1')).toBe(true);
    await runner.resume('run-1', approve, 'appr-1'); // the same job again, after a restart
    expect(api.run().status).toBe('waiting_approval'); // still waiting for the owner
    expect(api.artifacts.some((a) => a.approved)).toBe(false);
    await runner.resume('run-1', approve, 'appr-2');
    expect(api.run().status).toBe('done');
  });
  it('a resume with a wrong approval id does nothing, and one with no id still works', async () => {
    const { api, runner } = setup(one, [ai('v1')]);
    await runner.start('run-1');
    await runner.resume('run-1', approve, 'not-this-one');
    expect(api.run().status).toBe('waiting_approval');
    await runner.resume('run-1', approve);
    expect(api.run().status).toBe('done');
  });
});

describe('step 16: memory scope', () => {
  const mems = [
    memory('1', WS, 'brand', 'OWN brand voice'),
    memory('2', 'other-ws', 'brand', 'FOREIGN brand voice'),
    memory('3', WS, 'decision', 'not a research memory'),
    memory('4', WS, 'fact', 'OWN research fact'),
  ];
  it('never selects another workspace and respects the cap, brand first', () => {
    expect(selectMemories(mems, WS).map((m) => m.id)).toEqual(['1', '4']);
    expect(selectMemories([memory('5', WS, 'fact', 'x'.repeat(50)), memory('6', WS, 'brand', 'b'.repeat(40))], WS, 60).map((m) => m.id)).toEqual(['6']);
  });
  it('a memory from another workspace never reaches the prompt', async () => {
    const { runner, model } = setup(one, [ai('draft')], { memories: mems });
    await runner.start('run-1');
    const prompt = JSON.stringify(model.seen[0]);
    expect(prompt).toContain('OWN brand voice');
    expect(prompt).not.toContain('FOREIGN');
    expect(prompt).not.toContain('not a research memory');
  });
});

describe('step 17: observability', () => {
  it('a failed run shows its steps, model calls, errors and retry counts', async () => {
    const { api, runner } = setup(one, [ai('a'), ai('b'), ai('c')]);
    api.onSaveArtifact = () => { throw new Error('db down'); };
    await runner.start('run-1');
    expect(api.steps).toHaveLength(1);
    expect(api.modelCalls).toHaveLength(3);
    expect(api.stepsNamed('write')[0].attempts).toBe(3);
    expect(api.stepsNamed('write')[0].error).toBe('db down');
    expect(api.stepsNamed('write')[0].costUsd).toBeCloseTo(api.spentUsd, 10);
    expect(api.stepsNamed('write')[0]).toMatchObject({ provider: 'anthropic', model: 'claude-sonnet-5-5' });
    expect(api.events.filter((e) => e.type === 'step.finished').at(-1)?.data).toMatchObject({ status: 'failed', attempts: 3 });
  });
});

describe('output schemas', () => {
  const t = (id: string, dependsOn: string[]) => ({ id, epicId: 'EPIC-01', title: 'Some ticket', type: 'task' as const, description: 'd', storyIds: ['US-001'], dependsOn, estimatePoints: 3 });
  it('ticket_batch rejects cycles, unknown dependencies and duplicate ids', () => {
    expect(ticket_batch.safeParse({ tickets: [t('T-001', []), t('T-002', ['T-001'])] }).success).toBe(true);
    expect(ticket_batch.safeParse({ tickets: [t('T-001', ['T-002']), t('T-002', ['T-001'])] }).success).toBe(false);
    expect(ticket_batch.safeParse({ tickets: [t('T-001', ['T-009'])] }).success).toBe(false);
    expect(ticket_batch.safeParse({ tickets: [t('T-001', []), t('T-001', [])] }).success).toBe(false);
  });
  it('stack_options needs a recommendation that names an option', () => {
    const o = (id: string) => ({ id, name: 'n', components: { frontend: 'a', backend: 'b', database: 'c', hosting: 'd', other: 'e' }, pros: ['1', '2'], cons: ['1', '2'], fitNotes: 'f' });
    expect(stack_options.safeParse({ options: [o('A'), o('B')], recommendedId: 'A', reasoning: 'r' }).success).toBe(true);
    expect(stack_options.safeParse({ options: [o('A'), o('B')], recommendedId: 'C', reasoning: 'r' }).success).toBe(false);
  });
  it('brief fills the optional lists, so a short product input is enough', () => {
    expect(brief.parse({ name: 'n', problem: 'p', targetUsers: [{ persona: 'a', need: 'b' }] }).constraints).toEqual([]);
  });
});

describe('step 15: product intake', () => {
  it('turns the real run input into a valid brief', () => {
    const b = briefFromInput({ idea: 'A tool that backs up home servers. It runs nightly.', targetUsers: 'Home lab owners', constraints: 'Solo developer', existingStack: 'Docker, Postgres' });
    expect(b.name).toBe('A tool that backs up home servers');
    expect(b.targetUsers[0].persona).toBe('Home lab owners');
    expect(b.constraints).toEqual(['Solo developer']);
    expect(b.assumptions).toEqual(['Existing stack: Docker, Postgres']);
    expect(brief.safeParse(b).success).toBe(true);
    expect(briefFromInput({ idea: 'x'.repeat(2000), targetUsers: 'y' }).problem).toHaveLength(1000);
  });
});

describe('step 3: internal client', () => {
  const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  it('sends the service token and retries 5xx and network errors, then succeeds', async () => {
    const seen: Request[] = [];
    const replies = [() => { throw new TypeError('network'); }, () => res(503), () => res(200, { id: 's1' })];
    const api = new HttpApi('http://api', 'tok', { backoffMs: 1, fetch: (async (url: string, init: RequestInit) => {
      seen.push(new Request(url, init));
      return replies.shift()!();
    }) as never });
    expect(await api.upsertStep({ runId: 'r', position: 0, name: 'n' })).toEqual({ id: 's1' });
    expect(seen).toHaveLength(3);
    expect(seen[2].headers.get('x-internal-token')).toBe('tok');
    expect(seen[2].url).toBe('http://api/internal/steps');
  });
  it('does not retry a 4xx, and gives up after three tries on 5xx', async () => {
    let n = 0;
    const api = new HttpApi('http://api', 't', { backoffMs: 1, fetch: (async () => (++n, res(404))) as never });
    await expect(api.getArtifact('x')).rejects.toThrow(/404/);
    expect(n).toBe(1);
    n = 0;
    const down = new HttpApi('http://api', 't', { backoffMs: 1, fetch: (async () => (++n, res(500))) as never });
    await expect(down.getArtifact('x')).rejects.toThrow(/500/);
    expect(n).toBe(3);
  });
});

describe('step 2: queue connection', () => {
  it('parses the Redis URL, including the password', () => {
    expect(redisConnection('redis://:p%40ss@redis:6379')).toMatchObject({ host: 'redis', port: 6379, password: 'p@ss' });
  });
});

describe('the worker process', () => {
  it('refuses to start with LangSmith tracing set, and gets past that check without it', () => {
    const start = (env: Record<string, string>) => spawnSync('npx', ['tsx', 'src/main.ts'], { env: { PATH: process.env.PATH!, ...env }, encoding: 'utf8' });
    const bad = start({ LANGSMITH_TRACING: 'true' });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/LangSmith is not allowed/);
    expect(start({}).stderr).toMatch(/DATABASE_URL is required/); // the next check, so LangSmith passed
  }, 30_000);
});
