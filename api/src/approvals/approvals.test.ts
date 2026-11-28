// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decisionSchema } from './approvals.schema.js';

const parse = (v: unknown) => decisionSchema.safeParse(v);

test('a rejection needs a note, an approval does not', () => {
  assert.equal(parse({ decision: 'approved' }).success, true);
  assert.equal(parse({ decision: 'approved', note: 'Looks good', choice: 'idea-2' }).success, true);
  assert.equal(parse({ decision: 'rejected', note: 'Use the second idea.' }).success, true);

  const bare = parse({ decision: 'rejected' });
  assert.equal(bare.success, false);
  assert.deepEqual(!bare.success && bare.error.issues.map((i) => i.path.join('.')), ['note']);
  assert.equal(parse({ decision: 'rejected', note: '   ' }).success, false); // spaces are not a note
});

test('anything else in the body is rejected', () => {
  assert.equal(parse({ decision: 'maybe' }).success, false);
  assert.equal(parse({ decision: 'approved', runId: 'x' }).success, false);
  assert.equal(parse({}).success, false);
});
