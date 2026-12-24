import { describe, expect, it } from 'vitest';
import { Registry, type ModelCallRecord } from '../src/llm/index.js';
import { hostAllowed, htmlToText, isPrivateIp, parseHosts, safeFetch, type RawResponse, type Transport } from '../src/research/fetch.js';
import { openrouterSearch, SEARCH_USD } from '../src/research/search.js';
import { durationSeconds, parseChannelRef, parseVideoId, unitsUsed, youtubeRead } from '../src/research/youtube.js';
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

// youtube_read: no network, the Data API is answered by a fake that counts calls.
describe('youtube_read', () => {
  const UC = 'UC' + 'a'.repeat(22);
  const fakeYouTube = (fail?: number) => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      const u = new URL(url);
      const ok = (body: unknown) => new Response(JSON.stringify(body), { status: fail ?? 200 });
      if (fail) return ok({ error: { message: 'The request cannot be completed because you have exceeded your quota.' } });
      if (u.pathname.endsWith('/channels'))
        return ok({ items: [{ id: UC, snippet: { title: 'Home Lab', customUrl: '@homelab' }, statistics: { subscriberCount: '1200', videoCount: '40' }, contentDetails: { relatedPlaylists: { uploads: 'UUx' } } }] });
      if (u.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: 'aaaaaaaaaaa' } }, { contentDetails: { videoId: 'bbbbbbbbbbb' } }] });
      const ids = u.searchParams.get('id')!.split(',');
      return ok({ items: ids.filter((i) => i !== 'zzzzzzzzzzz').map((id) => ({ id, snippet: { title: `Video ${id}`, channelTitle: 'Home Lab', publishedAt: '2026-11-01T00:00:00Z', description: 'd'.repeat(500) }, contentDetails: { duration: 'PT1H2M3S' }, statistics: { viewCount: '9000', likeCount: '300' } })) });
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  };

  it('reads a channel and its latest uploads in 3 units, and answers the same question again from the cache', async () => {
    const { calls, fetchImpl } = fakeYouTube();
    const e = { apiKey: 'SECRET-KEY', runId: 'yt-1', fetchImpl };
    const r: any = await youtubeRead(e, { channel: '@homelab', maxVideos: 2 });
    expect(r.channel).toMatchObject({ id: UC, title: 'Home Lab', subscriberCount: 1200 });
    expect(r.videos).toHaveLength(2);
    expect(r.videos[0]).toMatchObject({ durationSeconds: 3723, viewCount: 9000, likeCount: 300, url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' });
    expect(r.videos[0].description).toHaveLength(300);
    expect([calls.length, r.quotaUnitsUsedThisRun, unitsUsed('yt-1')]).toEqual([3, 3, 3]);
    await youtubeRead(e, { channel: '@homelab', maxVideos: 2 });
    expect(calls.length).toBe(3); // cached: no new calls, no new units
    expect(unitsUsed('yt-1')).toBe(3);
    expect(calls.every((c) => !/search/.test(new URL(c).pathname))).toBe(true); // search.list (100 units) is never used
  });

  it('reports videos it could not find, and stops when the run quota is used up', async () => {
    const { fetchImpl } = fakeYouTube();
    const r: any = await youtubeRead({ apiKey: 'k', runId: 'yt-2', fetchImpl }, { videos: ['https://youtu.be/ccccccccccc', 'zzzzzzzzzzz'] });
    expect(r.videos).toHaveLength(1);
    expect(r.unavailable).toEqual(['zzzzzzzzzzz']);
    await expect(youtubeRead({ apiKey: 'k', runId: 'yt-3', limitUnits: 1, fetchImpl }, { channel: '@another' })).rejects.toThrow(/quota budget for this run is used up \(1 of 1/);
  });

  it('shows the API error without the key, and refuses references it cannot read cheaply', async () => {
    const { fetchImpl } = fakeYouTube(403);
    const err = (await youtubeRead({ apiKey: 'SECRET-KEY', runId: 'yt-4', fetchImpl }, { videos: ['ddddddddddd'] }).catch((e) => e)) as Error;
    expect(err.message).toMatch(/YouTube API 403: .*quota/);
    expect(err.message).not.toContain('SECRET-KEY');
    await expect(youtubeRead({ apiKey: 'k', runId: 'yt-5', fetchImpl }, { channel: 'Home Lab' })).rejects.toThrow(/Searching by name costs 100 units/);
    await expect(youtubeRead({ apiKey: 'k', runId: 'yt-5', fetchImpl }, { videos: ['not a video'] })).rejects.toThrow(/11-character ID/);
  });

  it('parses channel and video references and durations', () => {
    expect(parseChannelRef('@homelab')).toEqual({ forHandle: '@homelab' });
    expect(parseChannelRef('https://www.youtube.com/@homelab/videos')).toEqual({ forHandle: '@homelab' });
    expect(parseChannelRef(`https://youtube.com/channel/${UC}`)).toEqual({ id: UC });
    expect(parseChannelRef(UC)).toEqual({ id: UC });
    expect(parseChannelRef('https://evil.test/@homelab')).toBeNull();
    expect(parseChannelRef('https://www.youtube.com/c/oldname')).toBeNull();
    for (const v of ['dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 'https://youtube.com/shorts/dQw4w9WgXcQ'])
      expect(parseVideoId(v), v).toBe('dQw4w9WgXcQ');
    expect(parseVideoId('https://evil.test/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect([durationSeconds('PT45S'), durationSeconds('PT10M'), durationSeconds('P1DT1H'), durationSeconds('bad')]).toEqual([45, 600, 90000, undefined]);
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

  it('gives an agent a tool only when it is set up, and only when the agent lists it', () => {
    const a = api();
    const all = ['web_search', 'web_fetch', 'youtube_read', 'transcript_read'];
    expect(makeTools(all, env(a)).unavailable).toEqual(['web_search', 'web_fetch', 'youtube_read']); // nothing configured
    const set = makeTools(all, env(a, { search: async () => ({}), research: { youtubeKey: 'k', fetchHosts: ['example.com'] } }));
    expect(set.tools.map((t) => t.name)).toEqual(all);
    expect(makeTools(['web_fetch'], env(a, { research: { fetchHosts: [] } })).unavailable).toEqual(['web_fetch']); // an empty list allows nothing
    expect(makeTools(['memory_read'], env(a, { search: async () => ({}) })).tools.map((t) => t.name)).toEqual(['memory_read']); // not listed, not given
  });
});
