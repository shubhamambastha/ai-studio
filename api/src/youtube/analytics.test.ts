import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelAnalytics } from './analytics.js';

const NOW = Date.parse('2027-01-02T06:00:00Z');
const day = (n: number) => new Date(Date.parse('2026-12-30') - n * 86_400_000).toISOString().slice(0, 10); // 0 is the last day with figures
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function google({ rows = [] as unknown[][], money = () => json({ rows: [] }), items = [{ snippet: { title: 'My channel' }, statistics: { subscriberCount: '1100' } }] as unknown[], uploads = () => json({ items: [] }), videos = [] as unknown[] } = {}) {
  const asked: URL[] = [];
  const f = (async (u: string, init: RequestInit) => {
    const url = new URL(u);
    asked.push(url);
    assert.equal((init.headers as Record<string, string>).authorization, 'Bearer tok');
    const q = url.searchParams;
    if (url.pathname.endsWith('/channels')) return json({ items });
    if (url.pathname.endsWith('/playlistItems')) return uploads();
    if (url.pathname.endsWith('/videos') && q.get('part')!.includes('status')) return json({ items: videos });
    if (url.pathname.endsWith('/videos')) return json({ items: [{ id: 'aaa', snippet: { title: 'Kept' }, contentDetails: { duration: 'PT1M5S' } }] });
    if (q.get('metrics') === 'estimatedRevenue') return money();
    if (q.get('metrics') === 'estimatedMinutesWatched') return json({ rows: !rows.length ? [] : q.get('endDate') === day(0) ? [[90]] : [[60]] }); // totals, not per day
    if (q.get('dimensions') === 'video') return json({ rows: rows.length ? [['aaa', 70], ['gone', 30]] : [] });
    return json({ rows });
  }) as typeof fetch;
  return { f, asked };
}

test('the 28 days end where the figures end, missing days are 0, and each figure is compared with the 28 days before', async () => {
  // The day before: 50 views. This window: 100 on the last day, and nothing for the others.
  const { f, asked } = google({ rows: [[day(28), 50, 0, 0], [day(27), 20, 120, 20], [day(0), 80, 0, 0]], money: () => json({ rows: [[day(1), 12.5]] }) });
  const a = await channelAnalytics('tok', f, NOW);
  assert.equal(a.days.length, 28);
  assert.deepEqual([a.days[0], a.days[1].views, a.days[27]], [{ day: day(27), views: 20 }, 0, { day: day(0), views: 80 }]);
  assert.deepEqual(a.views, { value: 100, change: 100 });
  assert.deepEqual(a.watchHours, { value: 1.5, change: 50 });
  assert.deepEqual(a.subscribers, { value: 1100, change: 10 }); // 100 gained on 1000
  assert.deepEqual(a.revenue, { value: 12.5, change: null });
  assert.deepEqual(a.topVideos, [{ id: 'aaa', title: 'Kept', durationSeconds: 65, views: 70 }, { id: 'gone', title: 'Deleted video', durationSeconds: undefined, views: 30 }]);
  const watch = asked.filter((u) => u.searchParams.get('metrics') === 'estimatedMinutesWatched').map((u) => [u.searchParams.get('startDate'), u.searchParams.get('endDate')]);
  assert.deepEqual(watch, [[day(27), day(0)], [day(55), day(28)]]);
  const top = asked.find((u) => u.searchParams.get('dimensions') === 'video')!.searchParams;
  assert.deepEqual([top.get('startDate'), top.get('endDate')], [day(27), day(0)]);
});

test('no revenue for a channel that is not monetised, and a new channel has zeros', async () => {
  const a = await channelAnalytics('tok', google({ money: () => json({ error: { message: 'Forbidden' } }, 403) }).f, NOW);
  assert.equal(a.revenue, null);
  assert.deepEqual(a.views, { value: 0, change: null });
  assert.equal(a.days.at(-1)!.day, day(0));
  assert.deepEqual(a.topVideos, []);
});

test('an outage and an account without a channel are errors, not empty figures', async () => {
  await assert.rejects(channelAnalytics('tok', google({ money: () => json({}, 503) }).f, NOW), /503/);
  await assert.rejects(channelAnalytics('tok', google({ items: [] }).f, NOW), /no YouTube channel/);
});

test('latest uploads: public only, newest first, at most five, with live views; a channel without uploads has none', async () => {
  const items = [{ snippet: { title: 'My channel' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }];
  const v = (id: string, d: number, privacyStatus = 'public') => ({ id, snippet: { title: id, publishedAt: `2027-01-0${d}T10:00:00Z` }, contentDetails: { duration: 'PT40S' }, statistics: { viewCount: String(d * 10) }, status: { privacyStatus } });
  const uploads = () => json({ items: [{ contentDetails: { videoId: 'x' } }] });
  const a = await channelAnalytics('tok', google({ items, uploads, videos: [v('b', 2), v('hidden', 9, 'private'), v('a', 1), v('c', 3), v('d', 4), v('e', 5), v('f', 6)] }).f, NOW);
  assert.deepEqual(a.latest.map((x) => x.id), ['f', 'e', 'd', 'c', 'b']);
  assert.deepEqual(a.latest[0], { id: 'f', title: 'f', durationSeconds: 40, publishedAt: '2027-01-06T10:00:00Z', views: 60 });
  assert.deepEqual((await channelAnalytics('tok', google({ items, uploads: () => json({}, 404) }).f, NOW)).latest, []);
  await assert.rejects(channelAnalytics('tok', google({ items, uploads: () => json({}, 500) }).f, NOW), /500/);
});
