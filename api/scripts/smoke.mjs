// Smoke test for a running API: login, start a run, read it back.
//   OWNER_PASSWORD=... node scripts/smoke.mjs [baseUrl] [origin]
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
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
