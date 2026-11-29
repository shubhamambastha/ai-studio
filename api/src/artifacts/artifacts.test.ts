// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listArtifactsQuery } from './artifacts.schema.js';

test('artifact list query: filters, boolean, limits', () => {
  assert.equal(listArtifactsQuery.parse({}).limit, 50);
  assert.equal(listArtifactsQuery.parse({ approved: 'true' }).approved, true);
  assert.equal(listArtifactsQuery.parse({ approved: 'false' }).approved, false);
  assert.equal(listArtifactsQuery.safeParse({ approved: 'yes' }).success, false);
  assert.equal(listArtifactsQuery.safeParse({ workspaceId: 'x' }).success, false);
  assert.equal(listArtifactsQuery.safeParse({ limit: '201' }).success, false);
  assert.equal(listArtifactsQuery.safeParse({ kind: 'script', from: '2026-11-01', to: '2026-12-01' }).success, true);
});
