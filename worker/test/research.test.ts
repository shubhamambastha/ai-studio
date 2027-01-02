import { describe, expect, it } from 'vitest';
import { Registry, type ModelCallRecord } from '../src/llm/index.js';
import { hostAllowed, htmlToText, isPrivateIp, parseHosts, safeFetch, type RawResponse, type Transport } from '../src/research/fetch.js';
import { openrouterSearch, SEARCH_USD } from '../src/research/search.js';
import { videoWatcher } from '../src/research/watch.js';
import { makeTools } from '../src/tools.js';
import { FakeApi, WS } from './fakes.js';

// web_fetch: the allowlist and the private-address rules are the security boundary (docs/security.md, T4).
describe('web_fetch', () => {
  it('refuses private, loopback, link-local and reserved addresses, in every notation', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
      '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::1', '2001:db8::1', '2001::1', 'not-an-address'])
      expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '93.184.216.34', '172.32.0.1', '100.63.255.255', '2606:4700:4700::1111', '::ffff:8.8.8.8'])
      expect(isPrivateIp(ip), ip).toBe(false);
  });

  it('matches a host or its subdomains, and nothing that only ends the same way', () => {
    const hosts = parseHosts(' Example.com, *.docs.test ,, ');
    expect(hosts).toEqual(['example.com', 'docs.test']);
    expect(hostAllowed('example.com', hosts) && hostAllowed('a.b.example.com', hosts) && hostAllowed('docs.test', hosts)).toBe(true);
    expect(hostAllowed('notexample.com', hosts) || hostAllowed('example.com.evil.test', hosts)).toBe(false);
  });

  const page = (body: string, extra: Partial<RawResponse> = {}): RawResponse => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: Buffer.from(body), truncated: false, ...extra });
  const redirect = (to: string): RawResponse => ({ status: 302, headers: { location: to }, body: Buffer.alloc(0), truncated: false });
  /** A transport that answers from a table and remembers which addresses it was asked for. */
  const table = (answers: Record<string, RawResponse>) => {
    const asked: string[] = [];
    const transport: Transport = async (u) => (asked.push(u.href), answers[u.href] ?? { status: 404, headers: {}, body: Buffer.alloc(0), truncated: false });
    return { transport, asked };
  };
  const hosts = ['example.com'];

  it('returns the readable text of a page with its title, address and time, and drops scripts', async () => {
    const { transport } = table({ 'https://example.com/a': page('<html><head><title>Hi &amp; bye</title><script>evil()</script></head><body><h1>Head</h1><p>One &lt;two&gt;</p><style>p{}</style><p>Three</p></body></html>') });
    const r = await safeFetch('https://example.com/a', { hosts, transport });
    expect(r).toMatchObject({ url: 'https://example.com/a', status: 200, title: 'Hi & bye', truncated: false });
    expect(r.text).toBe('Head\nOne <two>\nThree');
    expect(Date.parse(r.retrievedAt)).toBeGreaterThan(0);
    expect(htmlToText('<p>a</p><p>b</p>').text).toBe('a\nb');
  });

  it('refuses what is not on the list, not https, on another port, with credentials, or an IP address of a private host', async () => {
    const { transport, asked } = table({});
    for (const [url, hs, why] of [
      ['https://other.com/', hosts, /not on the allowed list/],
      ['https://example.com/', [], /not on the allowed list/],
      ['http://example.com/', hosts, /Only https/],
      ['https://example.com:8443/', hosts, /default https port/],
      ['https://user:pw@example.com/', hosts, /credentials/],
      ['https://127.0.0.1/', ['127.0.0.1'], /private or reserved/],
      ['https://[::1]/', ['::1'], /private or reserved/],
      ['https://169.254.169.254/latest/meta-data', ['169.254.169.254'], /private or reserved/],
      ['file:///etc/passwd', hosts, /Only https/],
      ['nonsense', hosts, /valid URL/],
    ] as [string, string[], RegExp][])
      await expect(safeFetch(url, { hosts: hs, transport }), url).rejects.toThrow(why);
    expect(asked).toEqual([]); // nothing was requested
  });

  it('checks every redirect like a new request: a hop to another host or a private address is refused', async () => {
    const { transport, asked } = table({
      'https://example.com/go': redirect('https://evil.test/x'),
      'https://example.com/meta': redirect('https://127.0.0.1/'),
      'https://example.com/ok': redirect('/final'),
      'https://example.com/final': page('<p>Arrived</p>'),
    });
    await expect(safeFetch('https://example.com/go', { hosts, transport })).rejects.toThrow(/evil\.test/);
    await expect(safeFetch('https://example.com/meta', { hosts: [...hosts, '127.0.0.1'], transport })).rejects.toThrow(/private or reserved/);
    expect(asked).not.toContain('https://evil.test/x');
    expect((await safeFetch('https://example.com/ok', { hosts, transport })).text).toBe('Arrived');
  });

  it('stops redirect loops, non-text bodies, error statuses, and flags truncation', async () => {
    const { transport } = table({
      'https://example.com/loop': redirect('https://example.com/loop'),
      'https://example.com/pdf': page('%PDF', { headers: { 'content-type': 'application/pdf' } }),
      'https://example.com/big': page('<p>' + 'x'.repeat(50) + '</p>', { truncated: true }),
    });
    await expect(safeFetch('https://example.com/loop', { hosts, transport })).rejects.toThrow(/Too many redirects/);
    await expect(safeFetch('https://example.com/pdf', { hosts, transport })).rejects.toThrow(/Not a text page/);
    await expect(safeFetch('https://example.com/missing', { hosts, transport })).rejects.toThrow(/HTTP 404/);
    expect(await safeFetch('https://example.com/big', { hosts, transport, maxChars: 10 })).toMatchObject({ truncated: true, text: 'x'.repeat(10) });
  });

  it('with the real transport, a name that resolves to a private address is refused when connecting', async () => {
    await expect(safeFetch('https://localhost/', { hosts: ['localhost'], timeoutMs: 3000 })).rejects.toThrow(/private or reserved/);
  });
});

// web_search: the model layer is stubbed, so this checks what the tool does with a reply and what it records.
describe('web_search', () => {
  const sent: { url: string; body: any; auth: string }[] = [];
  const respond = (status: number, body: unknown): typeof fetch => async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(String(init!.body)), auth: (init!.headers as Record<string, string>).authorization });
    return new Response(JSON.stringify(body), { status });
  };
  const ok = (over: object = {}) => ({
    choices: [{ message: {
      content: ' The latest is 0.20.0, released in November. ',
      annotations: [
        { type: 'url_citation', url_citation: { url: 'https://restic.net/a', title: 'Restic 0.20.0', content: 'We are happy to announce 0.20.0' } },
        { type: 'url_citation', url_citation: { url: 'https://restic.net/a', title: 'Restic', content: 'same source twice' } },
        { type: 'url_citation', url_citation: { url: 'https://github.com/restic/restic/releases', title: 'Releases', content: '' } },
      ],
    } }],
    usage: { prompt_tokens: 9000, completion_tokens: 400, cost: 0.0081, server_tool_use_details: { web_search_requests: 1 } },
    ...over,
  });
  const run = (f: typeof fetch, remaining = 5) => {
    sent.length = 0;
    const sunk: ModelCallRecord[] = [];
    return { sunk, search: openrouterSearch({ creds: { apiKey: 'sk-or-secret' }, sink: (r) => void sunk.push(r), remainingUsd: () => remaining, registry: new Registry(), fetch: f }) };
  };

  it('searches once on Exa through OpenRouter, returns sources and the time, and records what OpenRouter billed', async () => {
    const { sunk, search } = run(respond(200, ok()));
    const r = await search('restic latest release');
    expect(sent[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(sent[0].auth).toBe('Bearer sk-or-secret');
    expect(sent[0].body.model).toBe('deepseek/deepseek-v4.1-flash-1214'); // the cheapest openrouter model in the registry
    expect([sent[0].body.max_tokens, sent[0].body.reasoning]).toEqual([1200 + 8000, { max_tokens: 8000 }]); // it reasons first
    expect(sent[0].body.tools).toEqual([{ type: 'openrouter:web_search', parameters: { engine: 'exa', max_uses: 1, max_results: 8 } }]);
    expect(r).toMatchObject({ query: 'restic latest release', untrusted: true, answer: 'The latest is 0.20.0, released in November.' });
    expect(r.results.map((x) => x.url)).toEqual(['https://restic.net/a', 'https://github.com/restic/restic/releases']); // the same source twice is listed once
    expect(r.citations[0]).toEqual({ url: 'https://restic.net/a', title: 'Restic 0.20.0', citedText: 'We are happy to announce 0.20.0' });
    expect(Date.parse(r.retrievedAt)).toBeGreaterThan(0);
    expect(sunk).toEqual([expect.objectContaining({ provider: 'openrouter', status: 'ok', inputTokens: 9000, outputTokens: 400, costUsd: 0.0081 })]);
  });

  it('prices from the registry when OpenRouter sends no cost, and adds the fee only for a search that ran', async () => {
    const priced = run(respond(200, ok({ usage: { prompt_tokens: 1_000_000, completion_tokens: 0, server_tool_use_details: { web_search_requests: 1 } } })));
    await priced.search('q q q');
    expect(priced.sunk[0].costUsd).toBeCloseTo(0.02 + SEARCH_USD, 6); // deepseek flash input is $0.02 per million
    const none = run(respond(200, ok({ usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } })));
    await none.search('q q q');
    expect(none.sunk[0].costUsd).toBeCloseTo(0.02, 6);
  });

  it('records a failed search, keeps the key out of the error, and refuses one the budget cannot cover', async () => {
    const failed = run(respond(429, { error: { message: 'Rate limited for sk-or-secret' } }));
    await expect(failed.search('q q q')).rejects.toMatchObject({ errorClass: 'rate_limit', message: expect.not.stringContaining('sk-or-secret') });
    expect(failed.sunk).toEqual([expect.objectContaining({ status: 'error', errorClass: 'rate_limit', costUsd: 0 })]);
    const broke = run(respond(200, ok()), 0.001);
    await expect(broke.search('q q q')).rejects.toMatchObject({ errorClass: 'budget' });
    expect(sent).toHaveLength(0); // refused before any request
  });
});

// video_watch: OpenRouter is a fake that answers one reply.
describe('video_watch', () => {
  const sent: any[] = [];
  const watcher = (o: { seconds?: number; remaining?: number; status?: number; body?: unknown } = {}) => {
    sent.length = 0;
    const sunk: ModelCallRecord[] = [];
    const watch = videoWatcher({
      creds: { apiKey: 'sk-or-secret' },
      sink: (r) => void sunk.push(r),
      remainingUsd: () => o.remaining ?? 2,
      durationSeconds: async () => ('seconds' in o ? o.seconds : 600),
      fetch: async (_url, init) => {
        sent.push(JSON.parse(String(init!.body)));
        return new Response(JSON.stringify(o.body ?? { choices: [{ message: { content: ' Opens with a question. ' } }], usage: { prompt_tokens: 60_000, completion_tokens: 500, cost: 0.094 } }), { status: o.status ?? 200 });
      },
    });
    return { watch, sunk };
  };

  it('sends the YouTube address to Gemini on AI Studio and records what OpenRouter billed', async () => {
    const { watch, sunk } = watcher();
    expect(await watch('dQw4w9WgXcQ')).toMatchObject({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', untrusted: true, notes: 'Opens with a question.' });
    expect(sent[0].provider).toEqual({ only: ['google-ai-studio'] }); // the only host that takes YouTube addresses
    expect(sent[0].messages[0].content[1]).toEqual({ type: 'video_url', video_url: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
    expect(sunk).toEqual([expect.objectContaining({ status: 'ok', inputTokens: 60_000, costUsd: 0.094 })]);
  });

  it('counts what the provider bills directly when OpenRouter uses the owner\'s own Google key', async () => {
    const { watch, sunk } = watcher({ body: { choices: [{ message: { content: 'x' } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.001, is_byok: true, cost_details: { upstream_inference_cost: 0.09 } } } });
    await watch('dQw4w9WgXcQ');
    expect(sunk[0].costUsd).toBeCloseTo(0.091, 6);
  });

  it('refuses, before any request, a video that is too long, has no known length, or would take over half of what the run has left', async () => {
    for (const [o, why] of [[{ seconds: 3601 }, /longer than 60 minutes/], [{ seconds: undefined }, /length/], [{ seconds: 0 }, /length/], [{ remaining: 0.4 }, /half of the remaining budget/]] as const) {
      const { watch, sunk } = watcher(o);
      await expect(watch('dQw4w9WgXcQ')).rejects.toThrow(why);
      expect([sent.length, sunk.length]).toEqual([0, 0]);
    }
  });

  it('records a failure without the key, and an empty answer is an error', async () => {
    const failed = watcher({ status: 400, body: { error: { message: 'Private video, key sk-or-secret' } } });
    await expect(failed.watch('dQw4w9WgXcQ')).rejects.toThrow(expect.not.stringContaining('sk-or-secret'));
    expect(failed.sunk).toEqual([expect.objectContaining({ status: 'error', costUsd: 0 })]);
    await expect(watcher({ body: { choices: [{ message: { content: '' } }], usage: {} } }).watch('dQw4w9WgXcQ')).rejects.toThrow(/no description/);
  });
});

// transcript_read, and which tools an agent gets.
describe('transcript_read and tool availability', () => {
  const api = () => new FakeApi({ workspaceId: WS, pipeline: { name: 'x', version: 1 }, input: {}, budgetUsd: 5, agents: {}, memories: [] });
  const env = (a: FakeApi, over = {}) => ({ api: a, runId: 'run-1', workspaceId: WS, memories: [], artifactIds: [], ...over });

  it('reads only a transcript of this workspace, a page at a time, with one message for every refusal', async () => {
    const a = api();
    (a.artifacts as unknown[]).push(
      { id: 't1', kind: 'transcript', workspaceId: WS, content: 'w'.repeat(25_000), approved: true },
      { id: 't2', kind: 'transcript', workspaceId: 'other-workspace', content: 'secret', approved: true },
      { id: 'n1', kind: 'script', workspaceId: WS, content: {}, approved: true },
    );
    const tool = makeTools(['transcript_read'], env(a)).tools[0];
    const first = JSON.parse(await tool.invoke({ artifactId: 't1' }));
    expect(first).toMatchObject({ offset: 0, nextOffset: 20_000, totalChars: 25_000, untrusted: true });
    expect(first.text).toHaveLength(20_000);
    expect(JSON.parse(await tool.invoke({ artifactId: 't1', offset: 20_000 }))).toMatchObject({ nextOffset: null });
    const msgs = await Promise.all(['t2', 'n1'].map((id) => tool.invoke({ artifactId: id }).catch((e: Error) => e.message)));
    expect(msgs).toEqual(['Not a transcript in this workspace', 'Not a transcript in this workspace']);
  });

  it('offers the vidIQ tools only with a key, and sends them to the API with the run', async () => {
    const a = api();
    const names = ['vidiq_keywords', 'vidiq_outliers', 'vidiq_title_score'];
    expect(makeTools(names, env(a, { research: { youtube: true, fetchHosts: [] } })).unavailable).toEqual(names);
    const e = env(a, { research: { youtube: false, vidiq: true, fetchHosts: [] } });
    const { tools } = makeTools(names, e);
    expect(JSON.parse(await tools[0].invoke({ keyword: 'home server', mode: 'rising' }))).toMatchObject({ untrusted: true });
    await tools[1].invoke({ keyword: 'home server' });
    await tools[2].invoke({ title: 'I built a NAS' });
    expect(a.vidiqCalls).toEqual([
      { runId: e.runId, input: { tool: 'keywords', keyword: 'home server', mode: 'rising' } },
      { runId: e.runId, input: { tool: 'outliers', keyword: 'home server' } },
      { runId: e.runId, input: { tool: 'title_score', title: 'I built a NAS' } },
    ]);
  });

  it('gives an agent a tool only when it is set up, and only when the agent lists it', () => {
    const a = api();
    const all = ['web_search', 'web_fetch', 'youtube_read', 'video_watch', 'transcript_read'];
    expect(makeTools(all, env(a)).unavailable).toEqual(['web_search', 'web_fetch', 'youtube_read', 'video_watch']); // nothing configured
    const set = makeTools(all, env(a, { search: async () => ({}), watch: async () => ({}), research: { youtube: true, fetchHosts: ['example.com'] } }));
    expect(set.tools.map((t) => t.name)).toEqual(all);
    expect(makeTools(['web_fetch'], env(a, { research: { fetchHosts: [] } })).unavailable).toEqual(['web_fetch']); // an empty list allows nothing
    expect(makeTools(['memory_read'], env(a, { search: async () => ({}) })).tools.map((t) => t.name)).toEqual(['memory_read']); // not listed, not given
  });
});
