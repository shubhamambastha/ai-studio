// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canCancel, whyNotRetryable } from './rules.js';

test('only a run that has not finished can be cancelled', () => {
  for (const s of ['queued', 'running', 'waiting_approval']) assert.equal(canCancel(s), true, s);
  for (const s of ['done', 'failed', 'cancelled']) assert.equal(canCancel(s), false, s);
});

test('a step is retryable only when it is the failed step of a failed run', () => {
  const failed = { status: 'failed' };
  assert.equal(whyNotRetryable(failed, { status: 'failed', position: 3 }, 3), null);
  assert.match(whyNotRetryable({ status: 'running' }, { status: 'failed', position: 3 }, 3)!, /Only a failed run/);
  assert.match(whyNotRetryable(failed, { status: 'done', position: 3 }, 3)!, /Only a failed step/);
  assert.match(whyNotRetryable(failed, { status: 'failed', position: 2 }, 3)!, /stopped at/);
});
