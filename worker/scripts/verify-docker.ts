// Runs the worker against the real Postgres (langgraph schema, aistudio_worker role) and the real Redis (BullMQ).
// The API is still the in-memory fake: part 2's internal endpoints do not exist yet.
// Run inside the compose network: see docs/build/04-langgraph-worker.md, "Verification".
import { Queue } from 'bullmq';
import pg from 'pg';
import { openCheckpointer } from '../src/checkpointer.js';
import { assertNoLangsmith, Registry } from '../src/llm/index.js';
import type { PipelineDef } from '../src/pipeline.js';
import { redisConnection, startConsumer } from '../src/queue.js';
import { Runner } from '../src/runner.js';
import { agent, ai, FakeApi, FakeModel, WS } from '../test/fakes.js';

assertNoLangsmith();
const need = (k: string) => process.env[k] || (() => { throw new Error(`${k} is required`); })();
const ok = (label: string, cond: boolean, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
};
const until = async (fn: () => boolean, ms = 10_000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 50))) if (fn()) return true;
  return false;
};

const def: PipelineDef = {
  name: 'verify',
  version: 1,
  items: [
    { type: 'agent', key: 'first', agent: 'Writer', kind: 'note', inputs: ['input'] },
    { type: 'agent', key: 'second', agent: 'Writer', kind: 'note', inputs: ['first'] },
    { type: 'gate', key: 'gate_note', reviews: 'second', reworkTo: 'second' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'second' },
  ],
};
const mkApi = (runId: string) => new FakeApi({ workspaceId: WS, pipeline: { name: 'verify', version: 1 }, input: { topic: 'x' }, budgetUsd: 5, agents: { Writer: agent('Writer') }, memories: [] }, runId);
const mkRunner = (api: FakeApi, cp: Awaited<ReturnType<typeof openCheckpointer>>, model: FakeModel) =>
  new Runner(api, cp, { verify: def }, { creds: () => ({ apiKey: 'k' }), model: model as never, registry: new Registry(), log: () => {} });

const url = need('DATABASE_URL');
const suffix = Date.now().toString(36);

// Step 1: the checkpointer creates its tables in `langgraph`, as the worker role.
const cp = await openCheckpointer(url);
const probe = new pg.Client({ connectionString: url });
await probe.connect();
const tables = (await probe.query("select table_name from information_schema.tables where table_schema = 'langgraph' order by 1")).rows.map((r) => r.table_name);
ok('step 1: checkpoint tables exist in langgraph', tables.includes('checkpoints'), tables.join(','));

// Step 2: a job from the queue moves a run to waiting_approval, and a resume job finishes it.
const runId = `verify-queue-${suffix}`;
const api = mkApi(runId);
const model = new FakeModel([ai('one'), ai('two')]);
const runner = mkRunner(api, cp, model);
const consumer = startConsumer(need('REDIS_URL'), runner, 1);
const queue = new Queue('runs', { connection: redisConnection(need('REDIS_URL')) });
await queue.add('start', { runId });
ok('step 2: start job runs to the gate', await until(() => api.run(runId).status === 'waiting_approval'), api.run(runId).status);
ok('step 2: statuses went queued -> running -> waiting_approval', api.statusLog.join('>') === 'running>waiting_approval', api.statusLog.join('>'));
await queue.add('resume', { runId, decision: { decision: 'approved' } });
ok('step 7: resume job finishes the run', await until(() => api.run(runId).status === 'done'), api.run(runId).status);
ok('step 7: the final artifact is approved', api.artifacts.at(-1)?.approved === true);

// Step 13: a second process picks the run up from the Postgres checkpoint, without rerunning step one.
const crashId = `verify-crash-${suffix}`;
const api2 = mkApi(crashId);
const m1 = new FakeModel([ai('one'), new Error('process died here')]);
await mkRunner(api2, cp, m1).start(crashId);
ok('step 13: first process failed at step two', api2.run(crashId).status === 'failed');
api2.run(crashId).status = 'running'; // what the API still says after a hard kill
const cp2 = await openCheckpointer(url); // a new connection, as after a restart
const m2 = new FakeModel([ai('two')]);
const again = mkRunner(api2, cp2, m2);
ok('step 13: recover() finds the run', (await again.recover()).includes(crashId));
ok('step 13: only step two ran again', m2.calls === 1 && api2.stepsNamed('first').length === 1 && api2.run(crashId).status === 'waiting_approval');

await consumer.close();
await queue.obliterate({ force: true }).catch(() => {});
await queue.close();
await cp.end();
await cp2.end();
await probe.end();
console.log(process.exitCode ? 'FAILED' : 'ALL PASSED');
