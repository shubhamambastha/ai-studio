// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listAuditQuery } from './audit.schema.js';

test('audit query: defaults, limits and dates', () => {
  const d = listAuditQuery.parse({});
  assert.equal(d.limit, 50);
  assert.equal(listAuditQuery.safeParse({ limit: '500' }).success, false);
  assert.equal(listAuditQuery.safeParse({ from: '2026-11-01', to: '2026-12-01T00:00:00Z', action: 'approval' }).success, true);
  assert.equal(listAuditQuery.safeParse({ from: 'yesterday' }).success, false);
  assert.equal(listAuditQuery.safeParse({ action: '' }).success, false);
});
