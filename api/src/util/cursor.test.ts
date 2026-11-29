// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeCursor, encodeCursor } from './cursor.js';

test('a cursor round-trips, and anything else is refused', () => {
  const c = { ts: '2026-11-28 20:06:51.713245+00', id: '6516edd2-30a8-43a4-aa67-314679b5f803' };
  assert.deepEqual(decodeCursor(encodeCursor(c)), c);
  for (const bad of ['zzz', '', Buffer.from('[1,2]').toString('base64url'), Buffer.from('["not a date","x"]').toString('base64url'), Buffer.from('["2026-11-28","; drop table runs"]').toString('base64url')]) {
    assert.equal(decodeCursor(bad), null, bad);
  }
});
