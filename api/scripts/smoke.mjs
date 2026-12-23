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
// --- Memory: nothing crosses workspaces ---
const workspaces = (await call('GET', '/workspaces')).body;
const wsA = workspaces.find((w) => w.kind === 'youtube');
const wsB = workspaces.find((w) => w.kind === 'product');
const tag = `smoke-${Date.now()}`;
const mem = (workspaceId, kind, content) => call('POST', '/memories', { workspaceId, kind, content });
const memA = (await mem(wsA.id, 'brand', `Smoke A ${tag}`)).body;
const memA2 = (await mem(wsA.id, 'fact', `Smoke A2 ${tag}`)).body;
const memB = (await mem(wsB.id, 'fact', `Smoke B ${tag}`)).body;
check('memory created by the owner: no source artifact, not edited', memA.source === 'owner' && memA.sourceArtifactId === null && memA.editedBy === null && memA.workspaceId === wsA.id, JSON.stringify(memA));
const listA = (await call('GET', `/memories?workspaceId=${wsA.id}`)).body.map((m) => m.id);
const listB = (await call('GET', `/memories?workspaceId=${wsB.id}`)).body.map((m) => m.id);
check("each workspace's list holds only its own memory", listA.includes(memA.id) && !listA.includes(memB.id) && listB.includes(memB.id) && !listB.includes(memA.id));
check('kind filter', (await call('GET', `/memories?workspaceId=${wsA.id}&kind=fact`)).body.every((m) => m.kind === 'fact'));
check('list without a workspace -> 400', (await call('GET', '/memories')).status === 400);
check("by id, from the other workspace: GET -> 404", (await call('GET', `/memories/${memA.id}?workspaceId=${wsB.id}`)).status === 404);
check('by id, from the other workspace: PATCH -> 404', (await call('PATCH', `/memories/${memA.id}?workspaceId=${wsB.id}`, { content: 'hijacked' })).status === 404);
check('by id, from the other workspace: DELETE -> 404', (await call('DELETE', `/memories/${memA.id}?workspaceId=${wsB.id}`)).status === 404);
check('the memory is untouched by those attempts', (await call('GET', `/memories/${memA.id}?workspaceId=${wsA.id}`)).body.content === `Smoke A ${tag}`);
const edited = await call('PATCH', `/memories/${memA.id}?workspaceId=${wsA.id}`, { kind: 'decision', content: `Edited ${tag}` });
check('edit records who and when', edited.status === 200 && edited.body.kind === 'decision' && edited.body.editedBy === 'owner' && !!edited.body.updatedAt, JSON.stringify(edited.body));
check('an empty edit -> 400', (await call('PATCH', `/memories/${memA.id}?workspaceId=${wsA.id}`, {})).status === 400);
check('moving a memory to another workspace is not allowed -> 400', (await call('PATCH', `/memories/${memA.id}?workspaceId=${wsA.id}`, { workspaceId: wsB.id })).status === 400);
const noWs = await mem('00000000-0000-4000-8000-000000000000', 'fact', 'x');
check('create in an unknown workspace -> 400 WORKSPACE_NOT_FOUND', noWs.status === 400 && noWs.body.code === 'WORKSPACE_NOT_FOUND');
check('delete -> 204', (await call('DELETE', `/memories/${memA.id}?workspaceId=${wsA.id}`)).status === 204);
check('deleted memory is gone', (await call('GET', `/memories/${memA.id}?workspaceId=${wsA.id}`)).status === 404);
try {
  const tomb = JSON.parse(execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'aistudio', '-d', 'aistudio', '-tA', '-c', `select detail from audit_events where action = 'memory.deleted' and target = '${memA.id}'`], { encoding: 'utf8' }));
  check('tombstone keeps what and where, never the text', tomb.workspaceId === wsA.id && tomb.kind === 'decision' && /^[0-9a-f]{64}$/.test(tomb.contentSha256) && !JSON.stringify(tomb).includes('Edited'), JSON.stringify(tomb));
} catch {
  console.log('skip tombstone check (docker compose not available here)');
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

  // The owner reads artifacts back: a library list without content, and one artifact in full.
  const sources = [{ id: 'S1', title: 'Workflow survey', url: 'https://example.com/survey', retrievedAt: '2026-11-28T10:00:00Z', kind: 'article' }];
  const scriptArt = (await worker('POST', '/internal/artifacts', { runId: id, stepId: s1.id, kind: 'script', content: { title: 'My script', script: [{ section: 'Hook', text: 'Hello.' }], sources } })).body;
  const lib = await call('GET', `/artifacts?runId=${id}`);
  const libIds = (lib.body.items ?? []).map((a) => a.id);
  check('artifact list: newest first, both artifacts of the run', lib.status === 200 && libIds[0] === scriptArt.id && libIds.includes(art.id), JSON.stringify(libIds));
  const listed = lib.body.items.find((a) => a.id === art.id);
  check('a list item has no content, and a title from the run', !('content' in listed) && listed.title === 'Smoke test: home server backups' && listed.kind === 'ideas' && listed.workspaceTitle === 'YouTube' && listed.pipelineName === 'youtube.ideas_to_script' && listed.approved === true, JSON.stringify(listed));
  check("a script's own title wins", lib.body.items.find((a) => a.id === scriptArt.id).title === 'My script');
  check('filter by kind', (await call('GET', `/artifacts?runId=${id}&kind=script`)).body.items.map((a) => a.id).join() === scriptArt.id);
  check('filter by approved', (await call('GET', `/artifacts?runId=${id}&approved=true`)).body.items.map((a) => a.id).join() === art.id && (await call('GET', `/artifacts?runId=${id}&approved=false`)).body.items.map((a) => a.id).join() === scriptArt.id);
  check('filter by workspace', (await call('GET', `/artifacts?workspaceId=${wsB.id}&runId=${id}`)).body.items.length === 0 && (await call('GET', `/artifacts?workspaceId=${wsA.id}&runId=${id}`)).body.items.length === 2);
  const pg1 = (await call('GET', `/artifacts?runId=${id}&limit=1`)).body;
  const pg2 = (await call('GET', `/artifacts?runId=${id}&limit=1&cursor=${pg1.nextCursor}`)).body;
  check('cursor paging, no overlap', pg1.items[0].id === scriptArt.id && pg2.items[0].id === art.id && pg2.nextCursor === null);
  check('future start date -> nothing', (await call('GET', `/artifacts?runId=${id}&from=2999-01-01`)).body.items.length === 0);
  check('bad cursor, bad filters -> 400', (await call('GET', '/artifacts?cursor=zzz')).status === 400 && (await call('GET', '/artifacts?workspaceId=x')).status === 400 && (await call('GET', '/artifacts?approved=maybe')).status === 400);
  const full = (await call('GET', `/artifacts/${scriptArt.id}`)).body;
  check('one artifact: content, sources, checksum, approval state', full.content?.script?.[0]?.text === 'Hello.' && full.sources?.length === 1 && full.sources[0].url === 'https://example.com/survey' && /^[0-9a-f]{64}$/.test(full.checksum) && full.approved === false && full.runId === id, JSON.stringify(full).slice(0, 250));
  check('an artifact with no sources has an empty list', (await call('GET', `/artifacts/${art.id}`)).body.sources?.length === 0);
  check('an unknown artifact, and a malformed id -> 404', (await call('GET', '/artifacts/00000000-0000-4000-8000-000000000000')).status === 404 && (await call('GET', '/artifacts/nope')).status === 404);

  // Assets: recorded by the media worker, listed for the owner.
  const file = { source: 'drive', sourceRef: `smoke-${id}`, storageUri: `footage/smoke-${id}.mp4`, mimeType: 'video/mp4', sizeBytes: 4_800_000_000, sha256: 'a'.repeat(64) };
  const asset = (await worker('POST', '/internal/assets', file)).body;
  const assets = await call('GET', '/assets?source=drive&limit=1');
  check('asset list: newest first, size as a number', assets.status === 200 && assets.body.items[0]?.id === asset.id && assets.body.items[0].sizeBytes === file.sizeBytes, JSON.stringify(assets.body).slice(0, 250));
  check('assets: filter by source, bad source and cursor -> 400', !(await call('GET', '/assets?source=nas')).body.items.some((a) => a.id === asset.id) && (await call('GET', '/assets?source=x')).status === 400 && (await call('GET', '/assets?cursor=zzz')).status === 400);

  // Instagram drafts: entries of one artifact, each with its own published mark.
  const set = (await worker('POST', '/internal/artifacts', { runId: id, stepId: s1.id, kind: 'instagram_drafts', content: { hooks: [{ text: 'Hook A' }, { text: 'Hook B' }], captions: [{ text: 'Caption' }], cta: 'Save this' } })).body;
  const drafts = async () => (await call('GET', '/drafts')).body.filter((d) => d.artifactId === set.id);
  const mark = (index, published) => call('PATCH', `/drafts/${set.id}`, { kind: 'hook', index, published });
  check('drafts: one per hook, caption and call to action', (await drafts()).map((d) => d.text).join() === 'Hook A,Hook B,Caption,Save this');
  check('a draft that is not approved can\'t be marked -> 422', (await mark(1, true)).status === 422);
  await worker('PATCH', `/internal/artifacts/${set.id}`, { approved: true });
  const marked = await mark(1, true);
  check('mark as published', marked.status === 200 && !!marked.body.publishedAt && (await drafts()).filter((d) => d.publishedAt).map((d) => d.text).join() === 'Hook B', JSON.stringify(marked.body));
  check('marking again keeps the first time', (await mark(1, true)).body.publishedAt === marked.body.publishedAt);
  check('take the mark back', (await mark(1, false)).body.publishedAt === null && (await drafts()).every((d) => !d.publishedAt));
  check('no such draft, or not a drafts artifact -> 404', (await mark(9, true)).status === 404 && (await call('PATCH', `/drafts/${art.id}`, { kind: 'hook', index: 0, published: true })).status === 404);
  check('both marks are audited', (await call('GET', '/audit-events?action=draft&limit=200')).body.items.filter((e) => e.target === set.id).map((e) => e.action).join() === 'draft.unpublished,draft.published');

  const gate = { runId: id, stepId: s1.id, key: `${id}:gate1:0`, action: 'approve_idea', preview: { ideas: [] } };
  const a1 = (await worker('POST', '/internal/approvals', gate)).body;
  const a2 = (await worker('POST', '/internal/approvals', gate)).body;
  check('approval open is idempotent on key', a1?.created === true && a2?.created === false && a1.id === a2.id, JSON.stringify([a1, a2]));

  // The owner decides. The run is waiting at the gate first, as the worker leaves it.
  await worker('POST', `/internal/runs/${id}/status`, { status: 'waiting_approval' });
  const inbox = (await call('GET', '/approvals?status=pending')).body;
  const item = inbox.find((x) => x.id === a1.id);
  check('inbox lists the pending approval with its context', item?.runId === id && item.stepName === 'idea_researcher' && item.workspaceTitle === 'YouTube' && item.previewText.includes('ideas'), JSON.stringify(item));
  const detail = (await call('GET', `/approvals/${a1.id}`)).body;
  check('approval detail has the full preview', Array.isArray(detail?.preview?.ideas) && detail.decision === 'pending');
  const noNote = await call('POST', `/approvals/${a1.id}/decision`, { decision: 'rejected' });
  check('rejection without a note -> 400 on note', noNote.status === 400 && !!noNote.body.fields?.note, JSON.stringify(noNote.body));
  check('unknown approval -> 404', (await call('POST', '/approvals/00000000-0000-4000-8000-000000000000/decision', { decision: 'approved' })).status === 404);

  const dkey = `decide-${Date.now()}`;
  const decide = { decision: 'rejected', note: 'Use the second idea.' };
  const dec = await call('POST', `/approvals/${a1.id}/decision`, decide, { 'idempotency-key': dkey });
  check('decision -> 200, run back to running', dec.status === 200 && dec.body.decision === 'rejected' && dec.body.run.status === 'running', JSON.stringify(dec.body));
  const replay = await call('POST', `/approvals/${a1.id}/decision`, decide, { 'idempotency-key': dkey });
  check('same Idempotency-Key -> the first result', replay.status === 200 && replay.body.decidedAt === dec.body.decidedAt);
  const again = await call('POST', `/approvals/${a1.id}/decision`, { decision: 'approved' });
  check('deciding again -> 409', again.status === 409 && again.body.code === 'APPROVAL_ALREADY_DECIDED', JSON.stringify(again.body));
  check('inbox no longer lists it', !(await call('GET', '/approvals?status=pending')).body.some((x) => x.id === a1.id));

  try {
    const job = execFileSync('docker', ['compose', 'exec', '-T', 'redis', 'sh', '-c', `redis-cli -a "$REDIS_PASSWORD" --no-auth-warning hget bull:runs:resume-${a1.id} data`], { encoding: 'utf8' });
    check('resume job queued with the decision', job.includes(id) && job.includes('"decision":"rejected"') && job.includes('Use the second idea.'), job);
    const audit = execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'aistudio', '-d', 'aistudio', '-tA', '-c', `select outcome from audit_events where action = 'approval.decided' and target = '${a1.id}'`], { encoding: 'utf8' });
    check('audit event written', audit.trim() === 'rejected', audit);
  } catch {
    console.log('skip resume job and audit checks (docker compose not available here)');
  }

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

  // A finished run has nothing to resume.
  const late = (await worker('POST', '/internal/approvals', { runId: id, key: `${id}:late`, action: 'approve_late', preview: {} })).body;
  const lateDecision = await call('POST', `/approvals/${late.id}/decision`, { decision: 'approved' });
  check('decision on a finished run -> 422', lateDecision.status === 422 && lateDecision.body.code === 'RUN_NOT_ACTIVE', JSON.stringify(lateDecision.body));

  const final = (await call('GET', `/runs/${id}`)).body;
  check('owner view: status done, spend, step name, timing', final.status === 'done' && final.spentUsd === '0.0123' && final.steps[0]?.name === 'idea_researcher' && !!final.steps[0].startedAt && !!final.steps[0].finishedAt && final.steps[0].costUsd === '0.0123', JSON.stringify(final).slice(0, 300));
  check('owner view: totals and approval', final.totals.modelCalls === 1 && final.totals.toolCalls === 1 && final.totals.inputTokens === 1000 && final.approvals[0]?.requestedAction === 'approve_idea' && final.approvals[0].decision === 'rejected', JSON.stringify(final.totals));

  // The worker's view of memory is one workspace's too.
  const prodPipeline = pipelines.find((p) => p.name === 'product.idea_to_tickets');
  const prodRun = (await call('POST', '/runs', { pipelineId: prodPipeline.id, input: { idea: 'A tool that turns notes into tickets', targetUsers: 'Solo founders' }, budgetUsd: '0.01' })).body.id;
  const ytCtx = (await worker('GET', `/internal/runs/${id}/context`)).body.memories.map((m) => m.content);
  const prodCtx = (await worker('GET', `/internal/runs/${prodRun}/context`)).body.memories.map((m) => m.content);
  check("a run's context holds only its workspace's memory", ytCtx.includes(memA2.content) && !ytCtx.includes(memB.content) && prodCtx.includes(memB.content) && !prodCtx.includes(memA2.content), JSON.stringify([ytCtx, prodCtx]));

  // --- Cancel and retry ---
  const docker = (service, ...cmd) => execFileSync('docker', ['compose', 'exec', '-T', service, ...cmd], { encoding: 'utf8' }).trim();
  const redisCli = (cmd) => docker('redis', 'sh', '-c', `redis-cli -a "$REDIS_PASSWORD" --no-auth-warning ${cmd}`);
  const auditCount = (action, target) => Number(docker('db', 'psql', '-U', 'aistudio', '-d', 'aistudio', '-tA', '-c', `select count(*) from audit_events where action = '${action}' and target = '${target}'`));
  const newRun = async (topic) => (await call('POST', '/runs', { pipelineId: pipeline.id, input: { topic }, budgetUsd: '0.01' })).body.id;
  const setStatus = (rid, status, error) => worker('POST', `/internal/runs/${rid}/status`, { status, error });

  const c1 = await newRun('Smoke cancel');
  const cancel1 = await call('POST', `/runs/${c1}/cancel`);
  check('cancel a queued run -> 200 with the flag set', cancel1.status === 200 && cancel1.body.cancelRequested === true && cancel1.body.status === 'queued', JSON.stringify(cancel1.body));
  check('the worker sees the flag', (await worker('GET', `/internal/runs/${c1}/flags`)).body?.cancelRequested === true);
  check('cancelling twice -> 200 again', (await call('POST', `/runs/${c1}/cancel`)).status === 200);
  await setStatus(c1, 'cancelled'); // what the worker does for a run that never started
  const lateCancel = await call('POST', `/runs/${c1}/cancel`);
  check('cancel a finished run -> 409 RUN_FINISHED', lateCancel.status === 409 && lateCancel.body.code === 'RUN_FINISHED', JSON.stringify(lateCancel.body));
  check('cancel an unknown run -> 404', (await call('POST', '/runs/00000000-0000-4000-8000-000000000000/cancel')).status === 404);

  const r1 = await newRun('Smoke retry');
  await setStatus(r1, 'running');
  const st = (await worker('POST', '/internal/steps', { runId: r1, position: 1, name: 'idea_researcher' })).body.id;
  const early = await call('POST', `/runs/${r1}/steps/${st}/retry`);
  check('retry while the run is running -> 422 STEP_NOT_RETRYABLE', early.status === 422 && early.body.code === 'STEP_NOT_RETRYABLE', JSON.stringify(early.body));
  await worker('PATCH', `/internal/steps/${st}`, { status: 'failed', error: 'boom' });
  await setStatus(r1, 'failed', 'boom');
  check("retry a step of another run -> 404", (await call('POST', `/runs/${r1}/steps/${s1.id}/retry`)).status === 404);
  const retry = await call('POST', `/runs/${r1}/steps/${st}/retry`);
  check('retry the failed step -> 200, run running, step queued, error cleared', retry.status === 200 && retry.body.status === 'running' && retry.body.error === null && retry.body.steps[0].status === 'queued', JSON.stringify(retry.body).slice(0, 300));
  check('retry again -> 422', (await call('POST', `/runs/${r1}/steps/${st}/retry`)).status === 422);

  try {
    check('cancel job in Redis', redisCli(`exists bull:runs:cancel-${c1}`) === '1');
    const waiting = redisCli('lrange bull:runs:wait 0 -1').split('\n').filter(Boolean);
    const retryJob = waiting.some((jid) => { const d = redisCli(`hget bull:runs:${jid} name`); return d === 'retry-step' && redisCli(`hget bull:runs:${jid} data`).includes(r1); });
    check('retry-step job in Redis', retryJob, waiting.join());
    check('audit: one cancel request, one retry request', auditCount('run.cancel_requested', c1) === 1 && auditCount('run.step_retry_requested', st) === 1);
  } catch (e) {
    console.log('skip cancel and retry job checks (docker compose not available here)', String(e).slice(0, 100));
  }

  // --- Execution history: steps with their calls, and totals by run, step and provider ---
  await worker('POST', '/internal/model-calls', { ...mc, status: 'error', errorClass: 'rate_limit', inputTokens: 0, outputTokens: 0, costUsd: 0, attempt: 2 });
  const step2 = (await worker('POST', '/internal/steps', { runId: id, position: 2, name: 'scriptwriter', agentId: ctx.agents['Scriptwriter'].id })).body.id;
  await worker('PATCH', `/internal/steps/${step2}`, { status: 'done' });
  await worker('POST', '/internal/model-calls', { ...mc, stepId: step2, provider: 'openai', model: 'gpt-5.4', inputTokens: 200, outputTokens: 100, costUsd: 0.0007 });
  const hist = (await call('GET', `/executions?runId=${id}`));
  const [e1, e2] = hist.body.executions ?? [];
  check('executions: steps in order, with agent name, calls and duration', hist.status === 200 && e1?.name === 'idea_researcher' && e1.agentName === 'Idea Researcher' && e1.modelCalls.length === 2 && e1.toolCalls.length === 1 && typeof e1.durationMs === 'number' && e2?.name === 'scriptwriter' && e2.modelCalls.length === 1, JSON.stringify(hist.body).slice(0, 300));
  const t = hist.body.totals;
  check('totals: tokens and cost for the run (cost is a 4-place string)', t?.calls === 3 && t.inputTokens === 1200 && t.outputTokens === 600 && t.costUsd === '0.0130' && t.errors === 1, JSON.stringify(t));
  const prov = Object.fromEntries((t?.byProvider ?? []).map((p) => [p.provider, p]));
  check('totals by provider', prov.anthropic?.calls === 2 && prov.anthropic.costUsd === '0.0123' && prov.anthropic.errors === 1 && prov.openai?.calls === 1 && prov.openai.costUsd === '0.0007', JSON.stringify(t?.byProvider));
  check('totals by step, with the step name', t?.byStep.map((s) => `${s.name}:${s.calls}:${s.costUsd}`).join() === 'idea_researcher:2:0.0123,scriptwriter:1:0.0007', JSON.stringify(t?.byStep));
  const call1 = e1?.modelCalls[0];
  check('a model call has a prompt hash and size, and no prompt', call1?.promptHash === 'abc' && call1.promptChars === 4000 && !Object.keys(call1).some((k) => /^prompt(Text)?$|^messages$/.test(k)), JSON.stringify(call1));
  check('a tool call has its redacted input and an output summary', e1?.toolCalls[0]?.inputRedacted?.apiKey === '[redacted]' && e1.toolCalls[0].outputSummary === '[]');
  const one = await call('GET', `/executions/${s1.id}`);
  check('one execution adds its input and output', one.status === 200 && one.body.input?.topic === 'x' && one.body.output?.artifactId === art.id && one.body.modelCalls.length === 2, JSON.stringify(one.body).slice(0, 200));
  const mcs = (await call('GET', `/model-calls?runId=${id}`)).body;
  check('model-calls: every call with the same totals', mcs.items?.length === 3 && mcs.totals?.costUsd === '0.0130');
  check('a run with no calls has zero totals', (await call('GET', `/model-calls?runId=${c1}`)).body.totals.costUsd === '0.0000');
  check('executions without runId -> 400', (await call('GET', '/executions')).status === 400);
  check('executions of an unknown run -> 404', (await call('GET', '/executions?runId=00000000-0000-4000-8000-000000000000')).status === 404);
  check('an unknown execution -> 404', (await call('GET', '/executions/00000000-0000-4000-8000-000000000000')).status === 404);

  // --- Live stream: events arrive in order, quickly, and a reconnect picks up where it left off ---
  const openStream = async (rid, lastId) => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15_000); // never hang the smoke test
    const res = await fetch(`${base}/runs/${rid}/events`, { signal: abort.signal, headers: { origin, cookie, ...(lastId ? { 'last-event-id': String(lastId) } : {}) } });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    return {
      status: res.status,
      type: res.headers.get('content-type'),
      // Reads until `n` events have arrived, or `ms` has passed.
      async read(n, ms = 3000) {
        const got = [];
        const deadline = Date.now() + ms;
        while (got.length < n && Date.now() < deadline) {
          const chunk = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r(null), Math.max(1, deadline - Date.now())))]);
          if (!chunk || chunk.done) break;
          buf += decoder.decode(chunk.value, { stream: true });
          let cut;
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const frame = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            if (frame.startsWith(':')) continue; // heartbeat comment
            const field = (name) => frame.split('\n').find((l) => l.startsWith(`${name}:`))?.slice(name.length + 1).trim();
            got.push({ id: field('id'), type: field('event'), data: JSON.parse(field('data')), at: Date.now() });
          }
        }
        return got;
      },
      close: () => { clearTimeout(timer); return reader.cancel().catch(() => {}); },
    };
  };
  const sr = await newRun('Smoke stream');
  const post = (type, data) => worker('POST', '/internal/events', { runId: sr, type, data });
  check('stream without a cookie -> 401', (await fetch(`${base}/runs/${sr}/events`)).status === 401);
  check('stream of an unknown run -> 404', (await call('GET', '/runs/00000000-0000-4000-8000-000000000000/events')).status === 404);

  const live = await openStream(sr);
  check('stream opens as text/event-stream', live.status === 200 && live.type?.startsWith('text/event-stream'), `${live.status} ${live.type}`);
  const t0 = Date.now();
  await post('step.started', { name: 'idea_researcher' });
  await post('model.turn', { inputTokens: 1000, outputTokens: 500, costUsd: '0.0123' });
  await post('step.finished', { status: 'done' });
  const first = await live.read(3);
  check('a connected client gets step and model-turn events in order', first.map((e) => e.type).join() === 'step.started,model.turn,step.finished' && first.map((e) => e.id).join() === '1,2,3', JSON.stringify(first.map((e) => [e.id, e.type])));
  check('they arrive within a second', first.length === 3 && first[2].at - t0 < 1000, `${first[2]?.at - t0} ms`);
  check('an event carries type, run, sequence and time', first[1].data.type === 'model.turn' && first[1].data.runId === sr && first[1].data.sequence === 2 && !!first[1].data.createdAt && first[1].data.data.costUsd === '0.0123');
  await live.close();

  await post('approval.opened', { key: 'k' }); // while no client is connected
  await post('step.started', { name: 'next' });
  const again2 = await openStream(sr, 2);
  const missed = await again2.read(3);
  check('a reconnect with Last-Event-ID gets what it missed, in order', missed.map((e) => e.id).join() === '3,4,5', JSON.stringify(missed.map((e) => [e.id, e.type])));
  await post('run.status_changed', { status: 'running' });
  const next = await again2.read(1);
  check('and then keeps receiving live events', next[0]?.id === '6' && next[0].type === 'run.status_changed', JSON.stringify(next));
  await again2.close();
  const fresh = await openStream(sr);
  check('a new client gets the whole history', (await fresh.read(6)).map((e) => e.id).join() === '1,2,3,4,5,6');
  await fresh.close();
  check('GET /runs/:id still works as the polling fallback', (await call('GET', `/runs/${sr}`)).status === 200);

  // --- Audit log: what the owner can read, and that nobody can change it ---
  const sw = (await call('GET', '/agents')).body.find((a) => a.name === 'Scriptwriter');
  const swFull = (await call('GET', `/agents/${sw.id}`)).body;
  check('agent edit -> 200 (the same value, so nothing really changes)', (await call('PATCH', `/agents/${sw.id}`, { temperature: swFull.temperature })).status === 200);
  const events = (await call('GET', '/audit-events?limit=200')).body.items;
  const has = (action, target) => events.some((e) => e.action === action && (target === undefined || e.target === target));
  check('the log shows logins, a decision, a cancel, a retry, a memory delete and an agent edit',
    has('auth.login') && has('approval.decided', a1.id) && has('run.cancel_requested', c1) && has('run.step_retry_requested', st) && has('memory.deleted', memA.id) && has('agent.updated', sw.id),
    events.map((e) => e.action).join());
  const edit = events.find((e) => e.action === 'agent.updated' && e.target === sw.id);
  check('an agent edit names the changed fields, not their values', JSON.stringify(edit.detail.changed) === '["temperature"]' && !JSON.stringify(edit).includes('systemPrompt'), JSON.stringify(edit));
  check('items are newest first', events.every((e, i) => i === 0 || BigInt(events[i - 1].id) > BigInt(e.id)));

  const byPrefix = (await call('GET', '/audit-events?action=approval&limit=200')).body.items;
  check('action filter matches a whole prefix', byPrefix.length > 0 && byPrefix.every((e) => e.action.startsWith('approval.')) && byPrefix.some((e) => e.action === 'approval.decided'));
  const exact = (await call('GET', '/audit-events?action=approval.decided&limit=200')).body.items;
  check('action filter matches one exact action', exact.length > 0 && exact.every((e) => e.action === 'approval.decided'));
  const page1 = (await call('GET', '/audit-events?limit=2')).body;
  const page2 = (await call('GET', `/audit-events?limit=2&cursor=${page1.nextCursor}`)).body;
  check('cursor paging goes back in time without overlap', page1.items.length === 2 && !!page1.nextCursor && page2.items.length === 2 && BigInt(page2.items[0].id) < BigInt(page1.items[1].id));
  check('future start date -> nothing', (await call('GET', '/audit-events?from=2999-01-01')).body.items.length === 0);
  check('old end date -> nothing', (await call('GET', '/audit-events?to=2000-01-01')).body.items.length === 0);
  check('bad cursor -> 400', (await call('GET', '/audit-events?cursor=zzz')).status === 400);
  check('limit over 200 -> 400', (await call('GET', '/audit-events?limit=500')).status === 400);
  check('no route changes the log (POST, PATCH, DELETE -> 404)', (await call('POST', '/audit-events', {})).status === 404 && (await call('PATCH', '/audit-events/1', {})).status === 404 && (await call('DELETE', '/audit-events/1')).status === 404);

  // The database itself refuses, whatever the API code does. This is the application's own role.
  const psql = (sql) => execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'aistudio', '-d', 'aistudio', '-v', 'ON_ERROR_STOP=1', '-c', `set role aistudio_app; ${sql}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const refused = (sql) => { try { psql(sql); return false; } catch (e) { return String(e.stderr).includes('permission denied'); } };
  try {
    check('database role aistudio_app cannot UPDATE audit events', refused("update audit_events set actor = 'x'"));
    check('database role aistudio_app cannot DELETE audit events', refused('delete from audit_events'));
    check('database role aistudio_app cannot TRUNCATE audit events', refused('truncate audit_events'));
    check('database role aistudio_app can still add one', !refused("insert into audit_events (actor, action, outcome) select 'smoke', 'smoke.probe', 'ok' where false"));
  } catch (e) {
    console.log('skip database role checks (docker compose not available here)', String(e).slice(0, 100));
  }
}
for (const m of [memA2, memB]) await call('DELETE', `/memories/${m.id}?workspaceId=${m.workspaceId}`); // leave no smoke memories behind
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
