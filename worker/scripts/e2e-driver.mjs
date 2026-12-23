// Plays the owner against a real API with the e2e worker attached. See docs/build/04-langgraph-worker.md.
//   OWNER_PASSWORD=... node worker/scripts/e2e-driver.mjs [baseUrl]
// Starts four runs (approve with one rework, Instagram drafts from its script, budget, cancel) and checks the record each leaves in the API.
const base = process.argv[2] ?? 'http://127.0.0.1:3101/api/v1';
const origin = 'http://localhost:3000';
const password = process.env.OWNER_PASSWORD;
if (!password) throw new Error('Set OWNER_PASSWORD');

let cookie = '';
let failed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { origin, ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) failed++;
};
const until = async (fn, ms = 20_000) => {
  for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) {
    const v = await fn();
    if (v) return v;
  }
  return null;
};
const status = async (id) => (await call('GET', `/runs/${id}`)).body;
const waitStatus = (id, want) => until(async () => ((await status(id)).status === want ? true : null));
const pendingFor = async (id, notId) =>
  until(async () => (await call('GET', '/approvals?status=pending')).body?.find((a) => a.runId === id && a.id !== notId));
const decide = (a, d) => call('POST', `/approvals/${a.id}/decision`, d);

/** Collect the run's server-sent events: [{ seq, type }]. */
function listen(id) {
  const out = [];
  const ac = new AbortController();
  (async () => {
    const res = await fetch(`${base}/runs/${id}/events`, { headers: { origin, cookie }, signal: ac.signal });
    let buf = '';
    for await (const chunk of res.body) {
      buf += Buffer.from(chunk).toString();
      for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) {
        const m = buf.slice(0, i);
        const data = m.split('\n').find((l) => l.startsWith('data:'));
        if (data) { const e = JSON.parse(data.slice(5)); out.push({ seq: e.sequence, type: e.type }); }
      }
    }
  })().catch(() => {});
  return { out, stop: () => ac.abort() };
}

check('login', (await call('POST', '/auth/login', { password })).status === 200);
const pipeline = (await call('GET', '/pipelines')).body.find((p) => p.name === 'youtube.ideas_to_script');
check('seeded pipeline found', !!pipeline);
const start = async (budgetUsd) =>
  (await call('POST', '/runs', { pipelineId: pipeline.id, input: { topic: 'E2E: home server backups', targetMinutes: 5 }, ...(budgetUsd ? { budgetUsd } : {}) })).body;
const created = [];

// P. Product pipeline: three gates, all approved. Ends with an approved ticket_batch.
if (process.env.PRODUCT) {
  const prod = (await call('GET', '/pipelines')).body.find((p) => p.name === 'product.idea_to_tickets');
  const r = (await call('POST', '/runs', { pipelineId: prod.id, input: { idea: 'E2E: a tool that backs up home servers every night.', targetUsers: 'Home lab owners', constraints: 'Solo developer' } })).body;
  created.push(r.id);
  let prev;
  for (const gate of ['gate_stack', 'gate_prd', 'gate_tickets']) {
    check(`product: waits at ${gate}`, await waitStatus(r.id, 'waiting_approval'));
    const a = await pendingFor(r.id, prev?.id);
    check(`product: approval is ${gate}`, a?.requestedAction === gate, JSON.stringify(a));
    prev = a;
    await decide(a, gate === 'gate_stack' ? { decision: 'approved', choice: 'A' } : { decision: 'approved' });
    if (gate !== 'gate_tickets') await until(async () => ((await status(r.id)).status === 'running' || (await pendingFor(r.id, a.id)) ? true : null), 5000);
  }
  check('product: run done', await waitStatus(r.id, 'done'));
  const d = await status(r.id);
  const names = d.steps.map((x) => x.name);
  check('product: steps in order', JSON.stringify(names) === JSON.stringify(['intake', 'market_researcher', 'stack_advisor', 'product_manager', 'story_writer', 'ticket_planner']), JSON.stringify(names));
  console.log(JSON.stringify({ runs: created }));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
}

// 0. Crash: kill the worker container mid-step. Needs the worker started with E2E_DELAY_MS=2500 (each model call 2.5 s).
if (process.env.CRASH) {
  const { execFileSync, spawnSync } = await import('node:child_process');
  const r = await start();
  created.push(r.id);
  check('crash: gate 1 reached', await waitStatus(r.id, 'waiting_approval'));
  const a1 = await pendingFor(r.id);
  await decide(a1, { decision: 'approved', choice: 'Idea number 1 for the channel' });
  check('crash: next step is running', await until(async () => (await status(r.id)).steps.some((x) => x.name === 'competitor_analyst' && x.status === 'running')));
  execFileSync('docker', ['kill', 'worker-e2e']);
  execFileSync('docker', ['start', 'worker-e2e']);
  console.log('worker killed mid-step and restarted');
  const a2 = await pendingFor(r.id, a1.id);
  check('crash: restarted worker finishes and reaches gate 2', a2?.requestedAction === 'gate_script', JSON.stringify(a2));
  const mid = await status(r.id);
  const names = mid.steps.map((x) => x.name);
  check('crash: each step exists once', JSON.stringify(names) === JSON.stringify(['idea_researcher', 'competitor_analyst', 'scriptwriter']), JSON.stringify(names));
  const calls0 = (await call('GET', `/model-calls?runId=${r.id}`)).body.items.filter((c) => c.stepId === mid.steps[0].id);
  check('crash: step one did not run again (2 model calls)', calls0.length === 2, String(calls0.length));
  console.log('waiting for the queue to re-deliver the stalled resume job (up to 120 s)...');
  const dropped = await until(() => (() => { const l = spawnSync('docker', ['logs', 'worker-e2e'], { encoding: 'utf8' }); return (l.stdout + l.stderr).includes('stale_resume_dropped'); })() || null, 120_000);
  check('crash: the stalled job was re-delivered and dropped as stale', !!dropped);
  const still = await status(r.id);
  const open = (await call('GET', '/approvals?status=pending')).body.find((a) => a.id === a2.id);
  check('crash: re-delivered resume did not answer gate 2', still.status === 'waiting_approval' && !!open, `${still.status} ${open?.decision}`);
  check('crash: gate 2 approved by the owner', (await decide(a2, { decision: 'approved' })).status === 200);
  check('crash: run done', await waitStatus(r.id, 'done'));
  console.log(JSON.stringify({ runs: created }));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
}

// 1. Happy path with one rework at the script gate.
const run = await start();
created.push(run.id);
const events = listen(run.id);
check('run queued', run.status === 'queued');
check('worker reaches gate 1 (waiting_approval)', await waitStatus(run.id, 'waiting_approval'));
const g1 = await pendingFor(run.id);
check('gate 1 approval is open and names its step', g1?.stepName === 'idea_researcher' && g1?.requestedAction === 'gate_pick_idea', JSON.stringify(g1));
check('gate 1 decision accepted', (await decide(g1, { decision: 'approved', choice: 'Idea number 2 for the channel' })).status === 200);
const g2 = await pendingFor(run.id, g1.id);
check('worker reaches gate 2 after research and script', g2?.requestedAction === 'gate_script', JSON.stringify(g2));
check('reject needs a note', (await decide(g2, { decision: 'rejected' })).status === 400);
check('gate 2 rejected with a note', (await decide(g2, { decision: 'rejected', note: 'Tighten the hook' })).status === 200);
const g2b = await pendingFor(run.id, g2.id);
check('rework opens a new approval', !!g2b && g2b.id !== g2.id, JSON.stringify(g2b));
check('gate 2 approved', (await decide(g2b, { decision: 'approved' })).status === 200);
check('run done', await waitStatus(run.id, 'done'));

const done = await status(run.id);
const names = done.steps.map((s) => s.name);
check('steps in order, rework got its own step', JSON.stringify(names) === JSON.stringify(['idea_researcher', 'competitor_analyst', 'scriptwriter', 'scriptwriter']), JSON.stringify(names));
check('every step done with attempts recorded', done.steps.every((s) => s.status === 'done' && s.attempts >= 1), JSON.stringify(done.steps.map((s) => [s.status, s.attempts])));
const calls = (await call('GET', `/model-calls?runId=${run.id}`)).body;
check('8 model calls (2 per step), each with tokens and cost', calls.items?.length === 8 && calls.items.every((c) => c.inputTokens === 1000 && Number(c.costUsd) > 0), JSON.stringify(calls).slice(0, 200));
const stepCost = done.steps.reduce((n, s) => n + Number(s.costUsd ?? 0), 0);
const callCost = calls.items.reduce((n, c) => n + Number(c.costUsd), 0);
check('step costs equal model-call costs', Math.abs(stepCost - callCost) < 1e-6, `${stepCost} vs ${callCost}`);
check('run totals match', Math.abs(Number(done.totals?.costUsd ?? done.spentUsd) - callCost) < 1e-6, JSON.stringify(done.totals));
const arts = await call('GET', `/artifacts?workspaceId=${pipeline.workspaceId}&kind=script`);
check('final script artifact approved', arts.body.items?.some((a) => a.runId === run.id && a.approved), JSON.stringify(arts.body).slice(0, 200));
await sleep(500);
events.stop();
const seqs = events.out.map((e) => e.seq);
check('events arrived in order', seqs.length > 10 && seqs.every((s, i) => i === 0 || s > seqs[i - 1]), JSON.stringify(seqs));
const types = new Set(events.out.map((e) => e.type));
check('events cover the lifecycle', ['run.status_changed', 'step.started', 'model.turn', 'artifact.created', 'step.finished', 'approval.opened', 'approval.decided'].every((t) => types.has(t)), [...types].join(','));

// 1b. Instagram: the approved script becomes drafts, with one rework. An unapproved script and another kind are refused.
const ig = (await call('GET', '/pipelines')).body.find((p) => p.name === 'instagram.script_to_drafts');
const fromScript = (scriptArtifactId) => call('POST', '/runs', { pipelineId: ig.id, input: { scriptArtifactId } });
const mine = arts.body.items.filter((a) => a.runId === run.id);
const refused = await fromScript(mine.find((a) => !a.approved).id);
check('instagram: the rejected script is refused', refused.status === 400 && /not approved/.test(refused.body.fields?.['input.scriptArtifactId']), JSON.stringify(refused.body));
const ideasArt = (await call('GET', `/artifacts?runId=${run.id}&kind=ideas`)).body.items[0];
check('instagram: another kind of artifact is refused', (await fromScript(ideasArt.id)).status === 400);
const started = await fromScript(mine.find((a) => a.approved).id);
check('instagram: starts from the approved script, named after it', started.status === 201 && started.body.input.topic === 'The script', JSON.stringify(started.body));
created.push(started.body.id);
const d1 = await pendingFor(started.body.id);
check('instagram: waits at its gate', d1?.requestedAction === 'gate_instagram_drafts', JSON.stringify(d1));
await decide(d1, { decision: 'rejected', note: 'Shorter captions' });
const d2 = await pendingFor(started.body.id, d1.id);
check('instagram: rework opens a new approval', !!d2);
await decide(d2, { decision: 'approved' });
check('instagram: run done', await waitStatus(started.body.id, 'done'));
const sets = (await call('GET', `/artifacts?runId=${started.body.id}&kind=instagram_drafts`)).body.items;
check('instagram: two sets saved, only the last approved', JSON.stringify(sets.map((a) => a.approved)) === '[true,false]', JSON.stringify(sets));

// 2. Budget: too small for the second model call of the first step.
const tight = await start('0.025');
created.push(tight.id);
check('tight-budget run fails with reason budget', await waitStatus(tight.id, 'failed'));
const t = await status(tight.id);
check('failure says budget', /budget/i.test(t.error ?? ''), t.error);
check('failed step recorded with error', t.steps[0]?.status === 'failed' && !!t.steps[0]?.error, JSON.stringify(t.steps[0]));

// 3. Cancel while waiting at a gate.
const c = await start();
created.push(c.id);
check('third run reaches its gate', await waitStatus(c.id, 'waiting_approval'));
check('cancel accepted', [200, 202, 204].includes((await call('POST', `/runs/${c.id}/cancel`)).status));
check('run cancelled', await waitStatus(c.id, 'cancelled'));

console.log(JSON.stringify({ runs: created }));
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
