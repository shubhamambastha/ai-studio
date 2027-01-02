import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boomOf, byBoom, type BoomVideo } from './boom.js';

const now = Date.parse('2027-01-02T00:00:00Z');
const v = (id: string, viewCount: number | undefined, o: Partial<BoomVideo> = {}): BoomVideo => ({ id, viewCount, publishedAt: '2026-11-01T00:00:00Z', durationSeconds: 600, ...o });

test('a score compares a video with the channel\'s other videos of its format, without new ones', () => {
  const hit = v('hit', 6000, { likeCount: 200, commentCount: 40 });
  const uploads = [hit, v('a', 500), v('b', 900), v('c', 1100), v('d', 9000),
    v('short', 1, { durationSeconds: 30 }), v('new', 1, { publishedAt: '2027-01-01T00:00:00Z' }), v('live', 0, { durationSeconds: 0 }), v('hidden', undefined)];
  assert.deepEqual(boomOf(hit, uploads, 2000, now), { usualViews: 1000, boomScore: 6, viewsPerSubscriber: 3, engagementRate: 0.04, stillGrowing: false });
});

test('no figure is made up: too few uploads, hidden counts, zero views, and live videos', () => {
  const four = ['a', 'b', 'c', 'd'].map((id) => v(id, 100));
  assert.equal(boomOf(v('x', 100), four.slice(1), 10, now).boomScore, undefined);
  assert.deepEqual(boomOf(v('x', 100), four, undefined, now), { usualViews: 100, boomScore: 1, viewsPerSubscriber: undefined, engagementRate: undefined, stillGrowing: false });
  assert.equal(boomOf(v('x', 0, { likeCount: 0, commentCount: 0 }), four, 0, now).engagementRate, undefined);
  assert.equal(boomOf(v('x', 50, { durationSeconds: 0 }), four, 10, now).boomScore, undefined);
  assert.equal(boomOf(v('x', 50), ['a', 'b', 'c', 'd'].map((id) => v(id, 0)), 10, now).boomScore, undefined); // not Infinity
});

test('a video under 7 days old is still growing, and scored ones come first', () => {
  assert.equal(boomOf(v('x', 1, { publishedAt: '2026-12-28T00:00:00Z' }), [], 1, now).stillGrowing, true);
  const rows = [{ ...v('plain', 9), boomScore: undefined }, { ...v('low', 5), boomScore: 0.5 }, { ...v('plain2', 99), boomScore: undefined }, { ...v('top', 1), boomScore: 7 }];
  assert.deepEqual(rows.sort(byBoom).map((r) => r.id), ['top', 'low', 'plain2', 'plain']);
});
