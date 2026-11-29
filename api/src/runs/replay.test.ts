// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayOrder } from './replay.js';

const ev = (sequence: number, type = 'step.started') => ({ sequence, type });
const seqs = (events: { sequence: number }[]) => events.map((e) => e.sequence);

test('a new client gets the whole log, in order', () => {
  assert.deepEqual(seqs(replayOrder(0, [ev(1), ev(2), ev(3)], [])), [1, 2, 3]);
});

test('a reconnecting client gets only what it missed', () => {
  assert.deepEqual(seqs(replayOrder(2, [ev(1), ev(2), ev(3), ev(4)], [])), [3, 4]);
  assert.deepEqual(seqs(replayOrder(4, [ev(1), ev(2), ev(3), ev(4)], [])), []);
});

test('events that arrived live while the log was read are merged once, in order', () => {
  // 3 is in both the log and the live buffer, 5 arrived live out of order with 4.
  assert.deepEqual(seqs(replayOrder(0, [ev(1), ev(2), ev(3)], [ev(5), ev(3), ev(4)])), [1, 2, 3, 4, 5]);
});

test('events the log no longer holds are simply absent: the client sees the jump in sequence', () => {
  assert.deepEqual(seqs(replayOrder(0, [ev(498), ev(499), ev(500)], [])), [498, 499, 500]);
});
