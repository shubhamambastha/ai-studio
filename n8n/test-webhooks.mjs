// Webhook tests for the two n8n workflows (part 6). Needs Node 22. No dependencies.
//
// Mock mode: run n8n/mock-services.mjs, point n8n at it (see docs/build/06-n8n.md), then
//   N8N_WEBHOOK_SECRET=... MOCK_URL=http://127.0.0.1:8089 node n8n/test-webhooks.mjs
//   Checks the secret, the validation, ordering, a failing task and a failing parent. Creates nothing real.
//
// Real mode: no MOCK_URL. Sends one real Telegram message, and creates real tasks in the list named by
//   CLICKUP_TEST_LIST_ID. Use a throwaway list, not CLICKUP_LIST_ID, and clear it afterwards.
import assert from 'node:assert/strict';

const { N8N_URL = 'http://127.0.0.1:5678', N8N_WEBHOOK_SECRET, MOCK_URL, CLICKUP_TEST_LIST_ID } = process.env;
if (!N8N_WEBHOOK_SECRET) throw new Error('N8N_WEBHOOK_SECRET is required');
const listId = MOCK_URL ? '901000000001' : CLICKUP_TEST_LIST_ID;
if (!listId) throw new Error('Real mode needs CLICKUP_TEST_LIST_ID (a throwaway list), or set MOCK_URL for mock mode');

async function post(path, body, secret = N8N_WEBHOOK_SECRET) {
  const res = await fetch(`${N8N_URL}/webhook/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secret ? { 'x-webhook-secret': secret } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const mock = async (method = 'GET') => (await fetch(`${MOCK_URL}/_log`, { method })).json();

let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${err.message.split('\n')[0]}`);
  }
}

const note = { type: 'test', runId: 'run-1', title: 'Approval waiting', message: 'Ticket plan is ready', link: 'https://studio.example/runs/run-1' };
const task = (ref, name, extra = {}) => ({ ref, name, description: `${name} description`, ...extra });

if (MOCK_URL) await mock('DELETE');

await check('notify: no secret is refused', async () => assert.equal((await post('notify', note, '')).status, 401));
await check('notify: wrong secret is refused', async () => assert.equal((await post('notify', note, 'nope')).status, 401));
await check('notify: missing title is a 400', async () => assert.equal((await post('notify', { ...note, title: '' })).status, 400));
await check('notify: a link that is not http(s) is a 400', async () =>
  assert.equal((await post('notify', { ...note, link: 'javascript:alert(1)' })).status, 400));
await check('notify: a valid request sends one message', async () => {
  const r = await post('notify', note);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  if (MOCK_URL) {
    const sent = (await mock()).filter((e) => e.kind === 'telegram');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].text, 'Approval waiting\nTicket plan is ready\nhttps://studio.example/runs/run-1');
  }
});

const batch = { idempotencyKey: 'test-key', listId, tasks: [] };
await check('clickup: no secret is refused', async () => assert.equal((await post('clickup-create', { ...batch, tasks: [task('a', 'A')] }, '')).status, 401));
await check('clickup: a listId that is not digits is a 400', async () =>
  assert.equal((await post('clickup-create', { ...batch, listId: '../team', tasks: [task('a', 'A')] })).status, 400));
await check('clickup: a child with an unknown parent is a 400', async () =>
  assert.equal((await post('clickup-create', { ...batch, tasks: [task('a', 'A', { parentRef: 'zzz' })] })).status, 400));
await check('clickup: empty task list is a 400', async () => assert.equal((await post('clickup-create', batch)).status, 400));

await check('clickup: parents first, children carry the parent id, results per task', async () => {
  if (MOCK_URL) await mock('DELETE');
  const r = await post('clickup-create', {
    ...batch,
    tasks: [
      task('E1', '[EPIC-01] Checkout'),
      task('T1', 'T-001 Cart', { parentRef: 'E1', points: 3, tags: ['backend'] }),
      task('T2', 'T-002 Payment', { parentRef: 'E1' }),
      task('S1', 'Standalone task'),
    ],
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results.map((x) => [x.ref, x.ok]).sort(), [['E1', true], ['S1', true], ['T1', true], ['T2', true]]);
  assert.ok(r.json.results.every((x) => x.id && x.url));
  if (MOCK_URL) {
    const made = (await mock()).filter((e) => e.kind === 'clickup');
    const epic = made.find((e) => e.name.startsWith('[EPIC-01]'));
    const kids = made.filter((e) => e.name.startsWith('T-00'));
    assert.equal(kids.length, 2);
    assert.ok(kids.every((k) => k.parent === epic.id), 'children point at the epic');
    assert.ok(made.indexOf(epic) < made.indexOf(kids[0]), 'epic created before its children');
    assert.equal(made.length, 4, 'every task created exactly once');
    assert.equal(kids.find((k) => k.name.startsWith('T-001')).points, 3);
  }
});

if (MOCK_URL) {
  await check('clickup: a task with a parentId becomes a subtask of that existing task (retry of a failed child)', async () => {
    await mock('DELETE');
    const r = await post('clickup-create', { ...batch, tasks: [task('T9', 'Retried child', { parentId: 'abc123' })] });
    assert.equal(r.json.results[0].ok, true);
    assert.equal((await mock())[0].parent, 'abc123');
  });
  await check('clickup: one failing task does not stop the others', async () => {
    await mock('DELETE');
    const r = await post('clickup-create', {
      ...batch,
      tasks: [task('E1', 'Epic'), task('T1', 'Good one', { parentRef: 'E1' }), task('T2', 'Bad one [FAIL]', { parentRef: 'E1' }), task('T3', 'Another good one', { parentRef: 'E1' })],
    });
    const byRef = Object.fromEntries(r.json.results.map((x) => [x.ref, x]));
    assert.deepEqual([byRef.E1.ok, byRef.T1.ok, byRef.T2.ok, byRef.T3.ok], [true, true, false, true]);
    assert.match(byRef.T2.error, /./);
    assert.equal((await mock()).filter((e) => e.kind === 'clickup').length, 3, 'E1, T1 and T3 once each: no duplicates');
  });
  await check('clickup: a failing parent is reported, its children are skipped, others still run', async () => {
    await mock('DELETE');
    const r = await post('clickup-create', {
      ...batch,
      tasks: [task('E1', 'Epic [FAIL]'), task('T1', 'Orphan', { parentRef: 'E1' }), task('E2', 'Epic two'), task('T2', 'Fine', { parentRef: 'E2' })],
    });
    const byRef = Object.fromEntries(r.json.results.map((x) => [x.ref, x]));
    assert.deepEqual([byRef.E1.ok, byRef.T1.ok, byRef.E2.ok, byRef.T2.ok], [false, false, true, true]);
    assert.match(byRef.T1.error, /parent/);
    assert.equal((await mock()).filter((e) => e.kind === 'clickup').length, 2, 'only E2 and T2 were created');
  });
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
