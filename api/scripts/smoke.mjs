// Smoke test for a running API: login, start a run, read it back, then act as the worker.
//   OWNER_PASSWORD=... INTERNAL_SERVICE_TOKEN=... node scripts/smoke.mjs [baseUrl] [origin]
// Without INTERNAL_SERVICE_TOKEN the worker section is skipped.
// WARNING: it starts a real run on a queue. With the worker running, that run calls the model.
// The budget is capped at $0.01 to keep the cost negligible. Rows it creates stay in the database.
import { execFileSync } from 'node:child_process';

const base = process.argv[2] ?? 'http://localhost:3001/api/v1';
const origin = process.argv[3] ?? 'http://localhost:3000';
const password = process.env.OWNER_PASSWORD;
if (!password) throw new Error('Set OWNER_PASSWORD');

let cookie = '';
let failed = 0;
async function call(method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { origin, ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`);
  if (!ok) failed++;
}

check('health', (await call('GET', '/health')).status === 200);
check('ready (database and Redis)', (await call('GET', '/health/ready')).status === 200);
check('no cookie -> 401', (await call('GET', '/runs')).status === 401);
check('wrong password -> 401', (await call('POST', '/auth/login', { password: 'wrong-password' })).status === 401);
check('login', (await call('POST', '/auth/login', { password })).status === 200);
check('me', (await call('GET', '/auth/me')).body?.user?.role === 'owner');

const pipelines = (await call('GET', '/pipelines')).body;
const pipeline = pipelines.find((p) => p.name === 'youtube.ideas_to_script');
check('seeded pipeline found (run the seed first)', !!pipeline);
if (!pipeline) process.exit(1);

const bad = await call('POST', '/runs', { pipelineId: pipeline.id, input: { topic: 'x', extra: 1 } });
check('bad input -> 400 with field errors', bad.status === 400 && !!bad.body.fields?.['input.topic'], JSON.stringify(bad.body));
check('budget over the limit -> 400', (await call('POST', '/runs', { pipelineId: pipeline.id, input: { topic: 'Home backups' }, budgetUsd: '9999' })).status === 400);

const key = `smoke-${Date.now()}`;
const start = { pipelineId: pipeline.id, input: { topic: 'Smoke test: home server backups', targetMinutes: 5 }, budgetUsd: '0.01' };
const first = await call('POST', '/runs', start, { 'idempotency-key': key });
check('start run -> 201, queued', first.status === 201 && first.body.status === 'queued', JSON.stringify(first.body));
const id = first.body.id;
check('run has an id', typeof id === 'string' && id.length === 36);
check('input defaults and budget saved', first.body.input?.targetMinutes === 5 && first.body.budgetUsd === '0.0100');
const again = await call('POST', '/runs', start, { 'idempotency-key': key });
check('same Idempotency-Key -> same run', again.body?.id === id, JSON.stringify(again.body));

const got = await call('GET', `/runs/${id}`);
check('GET /runs/:id', got.status === 200 && got.body.totals?.modelCalls === 0 && Array.isArray(got.body.steps));
const list = await call('GET', `/runs?workspaceId=${pipeline.workspaceId}&status=queued&limit=1`);
check('list finds it, newest first', list.body.items?.[0]?.id === id, JSON.stringify(list.body).slice(0, 200));
check('unknown run -> 404', (await call('GET', '/runs/00000000-0000-4000-8000-000000000000')).status === 404);

try {
  const out = execFileSync('docker', ['compose', 'exec', '-T', 'redis', 'sh', '-c', `redis-cli -a "$REDIS_PASSWORD" --no-auth-warning exists bull:runs:start-${id}`], { encoding: 'utf8' });
  check('start job exists in Redis', out.trim() === '1', out);
} catch {
  console.log('skip start job in Redis (docker compose not available here)');
}
// --- The worker's side: /internal/* with the service token, no cookie, no Origin ---
const token = process.env.INTERNAL_SERVICE_TOKEN;
if (!token) {
  console.log('skip worker section (set INTERNAL_SERVICE_TOKEN)');
} else {
  const worker = async (method, path, body, t = token) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(t ? { 'x-internal-token': t } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  check('internal: no token -> 401', (await worker('GET', `/internal/runs/${id}/flags`, undefined, '')).status === 401);
  check('internal: wrong token -> 401', (await worker('GET', `/internal/runs/${id}/flags`, undefined, 'x'.repeat(40))).status === 401);
  check('internal: the owner cookie is not enough -> 401', (await call('GET', `/internal/runs/${id}/flags`)).status === 401);
  const asWorker = await fetch(base + '/runs', { headers: { 'x-internal-token': token } });
  check('the service token does not open owner routes -> 401', asWorker.status === 401);

  const ctx = (await worker('GET', `/internal/runs/${id}/context`)).body;
  check('context: pipeline, budget and agent snapshot', ctx?.pipeline?.name === 'youtube.ideas_to_script' && ctx.budgetUsd === 0.01 && !!ctx.agents?.['Idea Researcher']?.systemPrompt && typeof ctx.agents['Scriptwriter'].temperature === 'number' && Array.isArray(ctx.memories), JSON.stringify(ctx).slice(0, 200));
  check('flags: not cancelled, nothing spent', JSON.stringify((await worker('GET', `/internal/runs/${id}/flags`)).body) === '{"cancelRequested":false,"spentUsd":0}');
  check('status -> running (204)', (await worker('POST', `/internal/runs/${id}/status`, { status: 'running' })).status === 204);
  check('running runs list has it', (await worker('GET', '/internal/runs?status=running')).body?.ids?.includes(id));

  const step = { runId: id, position: 1, name: 'idea_researcher', agentId: ctx.agents['Idea Researcher'].id, input: { topic: 'x' } };
  const s1 = (await worker('POST', '/internal/steps', step)).body;
  const s2 = (await worker('POST', '/internal/steps', step)).body;
  check('step upsert is idempotent on (run, position)', !!s1?.id && s1.id === s2?.id);
  check('step -> running (204)', (await worker('PATCH', `/internal/steps/${s1.id}`, { status: 'running', attempts: 1 })).status === 204);

  const big = 'x'.repeat(300_000);
  const art = (await worker('POST', '/internal/artifacts', { runId: id, stepId: s1.id, kind: 'ideas', content: { ideas: [], pad: big } })).body;
  check('artifact saved (300 KB body is accepted)', !!art?.id);
  const back = (await worker('GET', `/internal/artifacts/${art.id}`)).body;
  check('artifact read back', back?.kind === 'ideas' && back.content.pad.length === big.length);
  check('artifact approve (204)', (await worker('PATCH', `/internal/artifacts/${art.id}`, { approved: true })).status === 204);
  check('artifact approve rejects anything but true', (await worker('PATCH', `/internal/artifacts/${art.id}`, { approved: false })).status === 400);

  const gate = { runId: id, stepId: s1.id, key: `${id}:gate1:0`, action: 'approve_idea', preview: { ideas: [] } };
  const a1 = (await worker('POST', '/internal/approvals', gate)).body;
  const a2 = (await worker('POST', '/internal/approvals', gate)).body;
  check('approval open is idempotent on key', a1?.created === true && a2?.created === false && a1.id === a2.id, JSON.stringify([a1, a2]));

  const mc = { runId: id, stepId: s1.id, provider: 'anthropic', model: 'claude-sonnet-5-5', inputTokens: 1000, outputTokens: 500, costUsd: 0.0123, latencyMs: 900, status: 'ok', attempt: 1, promptHash: 'abc', promptChars: 4000 };
  check('model call recorded (204)', (await worker('POST', '/internal/model-calls', mc)).status === 204);
  check('flags: spend is the sum of model calls', (await worker('GET', `/internal/runs/${id}/flags`)).body?.spentUsd === 0.0123);
  check('tool call recorded (204)', (await worker('POST', '/internal/tool-calls', { runId: id, stepId: s1.id, toolName: 'memory_read', inputRedacted: { query: 'x', apiKey: 'sk-secret' }, outputSummary: '[]', status: 'ok', durationMs: 5 })).status === 204);
  check('event published (204)', (await worker('POST', '/internal/events', { runId: id, type: 'step.started', stepId: s1.id, data: { name: 'idea_researcher' } })).status === 204);
  check('step -> done with usage (204)', (await worker('PATCH', `/internal/steps/${s1.id}`, { status: 'done', output: { artifactId: art.id }, inputTokens: 1000, outputTokens: 500, costUsd: 0.0123, provider: 'anthropic', model: 'claude-sonnet-5-5' })).status === 204);

  check('bad body -> 400', (await worker('POST', '/internal/model-calls', { ...mc, provider: 'nope' })).status === 400);
  const orphan = await worker('POST', '/internal/steps', { ...step, runId: '00000000-0000-4000-8000-000000000000' });
  check('unknown run -> 400 REFERENCE_NOT_FOUND', orphan.status === 400 && orphan.body.code === 'REFERENCE_NOT_FOUND', JSON.stringify(orphan.body));
  check('unknown step -> 404', (await worker('PATCH', '/internal/steps/00000000-0000-4000-8000-000000000000', { status: 'done' })).status === 404);

  check('status -> done (204)', (await worker('POST', `/internal/runs/${id}/status`, { status: 'done' })).status === 204);
  check('a late status after done changes nothing (204)', (await worker('POST', `/internal/runs/${id}/status`, { status: 'running' })).status === 204);

  const final = (await call('GET', `/runs/${id}`)).body;
  check('owner view: status done, spend, step name, timing', final.status === 'done' && final.spentUsd === '0.0123' && final.steps[0]?.name === 'idea_researcher' && !!final.steps[0].startedAt && !!final.steps[0].finishedAt && final.steps[0].costUsd === '0.0123', JSON.stringify(final).slice(0, 300));
  check('owner view: totals and approval', final.totals.modelCalls === 1 && final.totals.toolCalls === 1 && final.totals.inputTokens === 1000 && final.approvals[0]?.requestedAction === 'approve_idea', JSON.stringify(final.totals));
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
