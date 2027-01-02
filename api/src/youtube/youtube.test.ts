/* eslint-disable @typescript-eslint/no-explicit-any */
// Run: npm test. No network and no database: the Data API is a fake that counts calls, and the pool is a small stand-in.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';

process.env.SESSION_SECRET ??= 's'.repeat(32);
const { durationSeconds, parseChannelRef, parseVideoId, searchChannels, unitsUsed, youtubeRead } = await import('./youtube.js');
const { YouTubeService } = await import('./youtube.service.js');
const { config } = await import('../config.js');

const UC = 'UC' + 'a'.repeat(22);
const memory = (now = Date.now) => {
  const m = new Map<string, { at: number; value: any }>();
  return { m, get: async (r: string) => m.get(r), set: async (r: string, value: any) => void m.set(r, { at: now(), value }) };
};
const fakeYouTube = (fail?: number) => {
  const calls: string[] = [];
  const fetchImpl = (async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: fail ?? 200 });
    if (fail) return ok({ error: { message: 'The request cannot be completed because you have exceeded your quota.' } });
    if (u.pathname.endsWith('/search')) return ok({ items: [{ id: { channelId: UC }, snippet: { title: 'Tom &amp; Jerry&#39;s', description: 'd' } }] });
    if (u.pathname.endsWith('/channels')) {
      if (u.searchParams.get('forHandle') === '@nobody') return ok({});
      return ok({ items: [{ id: UC, snippet: { title: 'Home Lab', customUrl: '@homelab' }, statistics: { subscriberCount: '1200', videoCount: '40' }, contentDetails: { relatedPlaylists: { uploads: 'UUx' } } }] });
    }
    if (u.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: 'aaaaaaaaaaa' } }, { contentDetails: { videoId: 'bbbbbbbbbbb' } }] });
    const ids = u.searchParams.get('id')!.split(',');
    return ok({ items: ids.filter((i) => i !== 'zzzzzzzzzzz').map((id) => ({ id, snippet: { title: `Video ${id}`, channelTitle: 'Home Lab', publishedAt: '2026-11-01T00:00:00Z', description: 'd'.repeat(500) }, contentDetails: { duration: 'PT1H2M3S' }, statistics: { viewCount: id.startsWith('b') ? '9000' : '10', likeCount: '300' } })) });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
};

test('reads a channel and its uploads in 3 units, and answers the same question again from what was saved', async () => {
  const { calls, fetchImpl } = fakeYouTube();
  const store = memory();
  const e = { apiKey: 'SECRET-KEY', runId: 'yt-1', fetchImpl, store };
  const r: any = await youtubeRead(e, { channel: '@homelab', maxVideos: 2 });
  assert.deepEqual([r.channel.id, r.channel.title, r.channel.subscriberCount], [UC, 'Home Lab', 1200]);
  assert.equal(r.videos.length, 2);
  assert.deepEqual([r.videos[0].durationSeconds, r.videos[0].viewCount, r.videos[0].url], [3723, 10, 'https://www.youtube.com/watch?v=aaaaaaaaaaa']);
  assert.equal(r.videos[0].description.length, 300);
  assert.deepEqual([calls.length, r.quotaUnitsUsedThisRun, unitsUsed('yt-1')], [3, 3, 3]);
  await youtubeRead(e, { channel: '@homelab', maxVideos: 2 });
  assert.deepEqual([calls.length, unitsUsed('yt-1')], [3, 3]);
  assert.ok([...store.m.keys()].every((k) => !k.includes('SECRET-KEY')));
  assert.ok(calls.every((c) => !/search/.test(new URL(c).pathname))); // an agent never searches
});

test('a saved answer is used for a day, Refresh always asks, and an old one is better than none', async () => {
  const day = 24 * 3600_000;
  let now = Date.parse('2027-01-01T00:00:00Z');
  const store = memory(() => now);
  const { calls, fetchImpl } = fakeYouTube();
  const read = (o = {}): Promise<any> => youtubeRead({ apiKey: 'k', fetchImpl, store, now: () => now, ...o }, { videos: ['eeeeeeeeeee'] });
  await read();
  now += day - 1;
  assert.equal((await read()).retrievedAt, '2027-01-01T00:00:00.000Z'); // says when YouTube gave it, not when it was read
  assert.equal(calls.length, 1);
  await read({ fresh: true });
  assert.equal(calls.length, 2);
  now += day;
  await read();
  assert.equal(calls.length, 3);
  const last = new Date(now).toISOString();
  now += 2 * day;
  const down = { fetchImpl: fakeYouTube(500).fetchImpl };
  assert.equal((await read(down)).retrievedAt, last);
  await assert.rejects(read({ ...down, fresh: true }), /YouTube API 500/);
});

test('reports videos it could not find, and stops when the run quota is used up', async () => {
  const { fetchImpl } = fakeYouTube();
  const r: any = await youtubeRead({ apiKey: 'k', runId: 'yt-2', fetchImpl }, { videos: ['https://youtu.be/ccccccccccc', 'zzzzzzzzzzz'] });
  assert.equal(r.videos.length, 1);
  assert.deepEqual(r.unavailable, ['zzzzzzzzzzz']);
  await assert.rejects(youtubeRead({ apiKey: 'k', runId: 'yt-3', limitUnits: 1, fetchImpl }, { channel: '@another' }), /quota budget for this run is used up \(1 of 1/);
});

test('shows the API error without the key, and refuses references it cannot read', async () => {
  const { fetchImpl } = fakeYouTube(403);
  await assert.rejects(youtubeRead({ apiKey: 'SECRET-KEY', runId: 'yt-4', fetchImpl }, { videos: ['ddddddddddd'] }), (e: Error) => /YouTube API 403: .*quota/.test(e.message) && !e.message.includes('SECRET-KEY'));
  await assert.rejects(youtubeRead({ apiKey: 'k', fetchImpl }, { channel: 'Home Lab' }), /A name alone is not enough/);
  await assert.rejects(youtubeRead({ apiKey: 'k', fetchImpl }, { videos: ['not a video'] }), /11-character ID/);
});

test('parses channel and video references and durations, and decodes names from a search', async () => {
  for (const s of ['@homelab', 'https://www.youtube.com/@homelab/videos', 'youtube.com/@homelab', 'm.youtube.com/@homelab?si=x']) assert.deepEqual(parseChannelRef(s), { forHandle: '@homelab' }, s);
  for (const s of ['@हिन्दी', `https://youtube.com/${encodeURIComponent('@हिन्दी')}`]) assert.deepEqual(parseChannelRef(s), { forHandle: '@हिन्दी' }, s);
  for (const s of [`https://youtube.com/channel/${UC}`, UC]) assert.deepEqual(parseChannelRef(s), { id: UC }, s);
  for (const s of ['https://evil.test/@homelab', 'https://notyoutube.com/@homelab', 'https://www.youtube.com/c/oldname', 'Home Lab', 'https://youtube.com/%E0%A4%A']) assert.equal(parseChannelRef(s), null, s);
  for (const v of ['dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'youtu.be/dQw4w9WgXcQ?si=x', 'm.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ']) assert.equal(parseVideoId(v), 'dQw4w9WgXcQ', v);
  for (const v of ['https://evil.test/watch?v=dQw4w9WgXcQ', 'youtube.com/@homelab', 'Home Lab', 'https://youtube.com/watch']) assert.equal(parseVideoId(v), null, v);
  assert.deepEqual([durationSeconds('PT45S'), durationSeconds('PT10M'), durationSeconds('P1DT1H'), durationSeconds('bad')], [45, 600, 90000, undefined]);
  assert.equal((await searchChannels({ apiKey: 'k', fetchImpl: fakeYouTube().fetchImpl }, 'tom'))[0].title, "Tom & Jerry's");
});

test('the saved list: a channel is added once, bad ones are explained, videos come most viewed first', async (t) => {
  const { fetchImpl } = fakeYouTube();
  t.mock.method(globalThis, 'fetch', fetchImpl);
  const saved: any[] = [];
  const query = async (sql: string, p: any[] = []) => {
    if (/from workspaces/.test(sql)) return { rowCount: p[0] === 'ws' ? 1 : 0, rows: [] };
    if (/^insert into competitors/.test(sql)) saved.push({ id: 'c1', channelId: p[1], channel_id: p[1], title: p[2] });
    if (/refreshed_at </.test(sql)) return { rows: [], rowCount: 0 };
    if (/competitors/.test(sql)) return { rows: p.includes('ghost') ? [] : saved, rowCount: saved.length };
    return { rows: [], rowCount: 0 };
  };
  const service = new YouTubeService({ query, connect: async () => ({ query, release() {} }) } as never);

  config.youtube.apiKey = '';
  await assert.rejects(service.add({ workspaceId: 'ws', channel: '@homelab' }), (e) => e instanceof UnprocessableEntityException && /YOUTUBE_API_KEY/.test(e.message));
  assert.deepEqual(await service.list('ws'), []); // the list itself needs no key
  config.youtube.apiKey = 'k';

  await assert.rejects(service.add({ workspaceId: 'ws', channel: 'Home Lab' }), BadRequestException);
  await assert.rejects(service.add({ workspaceId: 'ws', channel: '@nobody' }), /no channel at that address/);
  await assert.rejects(service.add({ workspaceId: 'other', channel: '@homelab' }), /workspace does not exist/);
  await service.add({ workspaceId: 'ws', channel: '@homelab' });
  await service.add({ workspaceId: 'ws', channel: `youtube.com/channel/${UC}` });
  assert.equal(saved.length, 1);

  const r = await service.videos('c1', 'ws');
  assert.deepEqual(r.videos.map((v) => v.viewCount), [9000, 10]);
  assert.ok(Date.now() - Date.parse(r.savedAt!) < 5000);
  await assert.rejects(service.videos('ghost', 'ws'), NotFoundException);

  await service.refreshAll('ws');
  t.mock.method(globalThis, 'fetch', fakeYouTube(403).fetchImpl);
  await assert.rejects(service.refreshAll('ws'), /Could not refresh Home Lab\. YouTube API 403/);
});

test('liked videos: saved once, scored against their own channel, and one bad channel or deleted video never hides the rest', async (t) => {
  const good = 'UC' + 'g'.repeat(22), bad = 'UC' + 'b'.repeat(22);
  const id = (c: string) => c.repeat(11);
  const gone = new Set<string>();
  t.mock.method(globalThis, 'fetch', (async (url: string) => {
    const u = new URL(url);
    const ok = (items: unknown[]) => new Response(JSON.stringify({ items }));
    if (u.pathname.endsWith('/channels')) return u.searchParams.get('id') === bad ? new Response('{}', { status: 500 }) : ok([{ id: good, snippet: { title: 'Good' }, statistics: { subscriberCount: '1000' }, contentDetails: { relatedPlaylists: { uploads: 'UUg' } } }]);
    if (u.pathname.endsWith('/playlistItems')) return ok(['1', '2', '3', '4', '5'].map((c) => ({ contentDetails: { videoId: id(c) } })));
    return ok(u.searchParams.get('id')!.split(',').filter((v) => !gone.has(v)).map((v) => ({
      id: v, snippet: { title: v, channelId: v === id('9') ? bad : good, publishedAt: '2026-01-01T00:00:00Z' }, contentDetails: { duration: 'PT10M' },
      statistics: { viewCount: v === id('1') ? '500' : '100', likeCount: '4', commentCount: '1' },
    })));
  }) as unknown as typeof fetch);
  const saved: any[] = [];
  const query = async (sql: string, p: any[] = []) => {
    if (/from workspaces/.test(sql)) return { rowCount: p[0] === 'ws' ? 1 : 0, rows: [] };
    if (/^insert into liked_videos/.test(sql)) { const r = { id: `l${saved.length}`, videoId: p[1], note: '' }; saved.push(r); return { rows: [r] }; }
    if (/^update liked_videos/.test(sql)) { const r = saved.find((x) => x.id === p[0]); if (r) r.note = p[2]; return { rows: r ? [r] : [] }; }
    return { rows: /from liked_videos/.test(sql) ? saved : [], rowCount: saved.length };
  };
  const service = new YouTubeService({ query, connect: async () => ({ query, release() {} }) } as never);
  config.youtube.apiKey = 'k';
  config.youtube.scores = true;
  t.after(() => { config.youtube.scores = false; });

  await assert.rejects(service.like({ workspaceId: 'ws', video: 'youtube.com/@homelab' }), /video link/);
  gone.add(id('0'));
  await assert.rejects(service.like({ workspaceId: 'ws', video: id('0') }), /no public video/);
  for (const v of [id('9'), `youtu.be/${id('1')}`, id('1'), id('8')]) await service.like({ workspaceId: 'ws', video: v });
  assert.equal(saved.length, 3);
  await service.editLiked('l1', { workspaceId: 'ws', note: 'the opening' });
  await assert.rejects(service.editLiked('nope', { workspaceId: 'ws', note: '' }), NotFoundException);

  gone.add(id('8'));
  const r: any = await service.liked('ws');
  const by = Object.fromEntries(r.videos.map((v: any) => [v.id[0], v]));
  assert.deepEqual([r.videos[0].id, by[1].boomScore, by[1].viewsPerSubscriber, by[1].engagementRate, by[1].note, by[1].subscriberCount], [id('1'), 5, 0.5, 0.01, 'the opening', 1000]);
  assert.deepEqual([by[9].viewCount, by[9].boomScore], [100, undefined]);
  assert.deepEqual([by[8].unavailable, by[8].likedId], [true, 'l2']);

  config.youtube.scores = false; // without the owner's yes, no figure of ours is sent
  const plain: any = await service.liked('ws');
  assert.equal(plain.videos.find((v: any) => v.id === id('1')).subscriberCount, 1000);
  assert.ok(plain.scores === false && plain.videos.every((v: any) => !('boomScore' in v) && !('viewsPerSubscriber' in v)));
});
