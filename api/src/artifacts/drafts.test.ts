// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftsIn, markDraftSchema } from './drafts.js';

const set = { artifactId: 'a1', title: 'T', approved: true, createdAt: new Date(0), metadata: {}, content: {} as unknown };

test('a set becomes one draft per hook, caption and call to action, with its own published mark', () => {
  const drafts = draftsIn({
    ...set,
    content: { hooks: [{ text: 'H0' }, { text: 'H1' }], captions: [{ text: 'C0' }], cta: 'Save this' },
    metadata: { published: { 'hook:1': '2026-12-23T00:00:00Z' } },
  });
  assert.deepEqual(drafts.map((d) => [d.id, d.text, d.publishedAt !== null]), [
    ['a1:hook:0', 'H0', false], ['a1:hook:1', 'H1', true], ['a1:caption:0', 'C0', false], ['a1:cta:0', 'Save this', false],
  ]);
});

test('malformed content is skipped, and the entries after it keep their index', () => {
  assert.deepEqual(draftsIn({ ...set, content: null, metadata: null }), []);
  assert.deepEqual(draftsIn({ ...set, content: { hooks: 'x', captions: [null, { text: 5 }, { text: ' ' }, { text: 'ok' }] } }).map((d) => d.id), ['a1:caption:3']);
});

test('a mark names one draft', () => {
  assert.equal(markDraftSchema.safeParse({ kind: 'hook', index: 0, published: true }).success, true);
  assert.equal(markDraftSchema.safeParse({ kind: 'reel', index: 0, published: true }).success, false);
  assert.equal(markDraftSchema.safeParse({ kind: 'hook', index: -1, published: true }).success, false);
  assert.equal(markDraftSchema.safeParse({ kind: 'hook', index: 0 }).success, false);
});
