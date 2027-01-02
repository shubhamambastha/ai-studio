// Run: npm test. vidIQ is a stubbed fetch, so no key and no credits are needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReply, VidiqAuthError, vidiqBalance, vidiqInput, vidiqRead } from './vidiq.js';

function stub(text: string, o: { sse?: boolean; status?: number; isError?: boolean } = {}) {
  const sent: { body: any; headers: Record<string, string> }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    sent.push({ body, headers: init.headers as Record<string, string> });
    if (o.status) return new Response('{}', { status: o.status });
    if (body.id === undefined) return new Response(null, { status: 202 });
    const reply = JSON.stringify({ jsonrpc: '2.0', id: body.id, result: body.method === 'initialize' ? {} : { content: [{ type: 'text', text }], isError: o.isError } });
    return new Response(o.sse ? `event: message\ndata: {"method":"notifications/progress"}\n\nevent: message\ndata: ${reply}\n\n` : reply, {
      headers: { 'content-type': o.sse ? 'text/event-stream' : 'application/json', 'mcp-session-id': 'sess-1' },
    });
  }) as typeof fetch;
  return { fetchImpl, sent, calls: () => sent.filter((s) => s.body.method === 'tools/call') };
}

test('a read does the handshake, keeps the session, and sends only the mapped tool and arguments', async () => {
  const s = stub('rows', { sse: true });
  const r = await vidiqRead({ apiKey: 'k', fetchImpl: s.fetchImpl }, 'run-1', vidiqInput.parse({ tool: 'keywords', keyword: 'home server' }));
  assert.deepEqual(s.sent.map((x) => x.body.method), ['initialize', 'notifications/initialized', 'tools/call']);
  assert.equal(s.sent[2].headers['mcp-session-id'], 'sess-1');
  assert.equal(s.sent[2].headers.authorization, 'Bearer k');
  assert.deepEqual(s.sent[2].body.params, { name: 'vidiq_keyword_research', arguments: { mode: 'research', keyword: 'home server', limit: 20 } });
  assert.equal(r.data, 'rows');
  assert.equal(r.untrusted, true);
  assert.equal(r.creditsUsedThisRun, 5);
});

test('rising sends a niche, outliers go to their own tool, and no other tool can be asked for', async () => {
  const s = stub('x');
  const e = { apiKey: 'k', fetchImpl: s.fetchImpl };
  await vidiqRead(e, 'run-2', vidiqInput.parse({ tool: 'keywords', keyword: 'budget nas', mode: 'rising' }));
  await vidiqRead(e, 'run-2', vidiqInput.parse({ tool: 'outliers', keyword: 'budget nas' }));
  await vidiqRead(e, 'run-2', vidiqInput.parse({ tool: 'title_score', title: 'I built a NAS for $90' }));
  await assert.rejects(vidiqRead(e, 'run-2', vidiqInput.parse({ tool: 'title_score', title: 'Another title' })), /15 of 15 credits/); // three lookups a run
  assert.deepEqual(s.calls().map((c) => c.body.params), [
    { name: 'vidiq_keyword_research', arguments: { mode: 'rising', niche: 'budget nas', limit: 20 } },
    { name: 'vidiq_outliers', arguments: { keyword: 'budget nas', contentType: 'long', limit: 10 } },
    { name: 'vidiq_score_title', arguments: { title: 'I built a NAS for $90', type: 'long' } },
  ]);
  assert.equal(vidiqInput.safeParse({ tool: 'vidiq_social_post_publish', keyword: 'abc' }).success, false);
});

test('the run budget stops a call before it is sent, and a repeat within a day is free', async () => {
  const s = stub('x');
  let now = Date.parse('2027-01-01');
  const e = { apiKey: 'k', limitCredits: 5, fetchImpl: s.fetchImpl, now: () => now };
  const first = vidiqInput.parse({ tool: 'keywords', keyword: 'proxmox' });
  await vidiqRead(e, 'run-3', first);
  await vidiqRead(e, 'run-3', first); // cached
  assert.equal(s.calls().length, 1);
  await assert.rejects(vidiqRead(e, 'run-3', vidiqInput.parse({ tool: 'keywords', keyword: 'docker' })), /used up \(5 of 5 credits\)/);
  assert.equal(s.calls().length, 1);
  now += 25 * 3600 * 1000;
  await vidiqRead(e, 'run-4', first);
  assert.equal(s.calls().length, 2);
});

test('failures: a refused key, a tool error, and neither shows the key', async () => {
  await assert.rejects(vidiqBalance({ apiKey: 'SECRET', fetchImpl: stub('', { status: 401 }).fetchImpl }), (e: Error) => e instanceof VidiqAuthError && !e.message.includes('SECRET'));
  await assert.rejects(vidiqBalance({ apiKey: 'SECRET', fetchImpl: stub('', { status: 503 }).fetchImpl }), /vidIQ answered 503/);
  await assert.rejects(vidiqRead({ apiKey: 'k', fetchImpl: stub('Not enough credits', { isError: true }).fetchImpl }, 'run-5', vidiqInput.parse({ tool: 'outliers', keyword: 'zfs' })), /Not enough credits/);
});

test('balance reads the credits left, and a stream without the answer is an error', async () => {
  assert.equal(await vidiqBalance({ apiKey: 'k', fetchImpl: stub('{"type":"limited","totalCredits":164}').fetchImpl }), 164);
  assert.throws(() => parseReply('text/event-stream', 'data: {"id":9}\n\n', 2), /no answer/);
});
