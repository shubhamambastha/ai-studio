// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemorySchema, listMemoriesQuery, scopeQuery, updateMemorySchema } from './memories.schema.js';

const ws = '4c71d8bf-b893-4a7c-93a9-fb01842f2480';

test('every memory request names its workspace', () => {
  assert.equal(listMemoriesQuery.safeParse({}).success, false);
  assert.equal(listMemoriesQuery.safeParse({ workspaceId: ws }).success, true);
  assert.equal(scopeQuery.safeParse({}).success, false); // by-id routes too
  assert.equal(scopeQuery.safeParse({ workspaceId: 'nope' }).success, false);
  assert.equal(createMemorySchema.safeParse({ kind: 'fact', content: 'x' }).success, false);
});

test('content is trimmed, bounded and required', () => {
  const ok = createMemorySchema.safeParse({ workspaceId: ws, kind: 'brand', content: '  Calm tone.  ' });
  assert.equal(ok.success && ok.data.content, 'Calm tone.');
  assert.equal(createMemorySchema.safeParse({ workspaceId: ws, kind: 'brand', content: '   ' }).success, false);
  assert.equal(createMemorySchema.safeParse({ workspaceId: ws, kind: 'brand', content: 'x'.repeat(5001) }).success, false);
  assert.equal(createMemorySchema.safeParse({ workspaceId: ws, kind: 'nope', content: 'x' }).success, false);
  assert.equal(createMemorySchema.safeParse({ workspaceId: ws, kind: 'fact', content: 'x', sourceArtifactId: ws }).success, false); // the owner can't claim a source
});

test('an edit changes content or kind and nothing else', () => {
  assert.equal(updateMemorySchema.safeParse({}).success, false);
  assert.equal(updateMemorySchema.safeParse({ kind: 'decision' }).success, true);
  assert.equal(updateMemorySchema.safeParse({ content: 'New text' }).success, true);
  assert.equal(updateMemorySchema.safeParse({ workspaceId: ws, content: 'x' }).success, false); // no moving between workspaces
});
