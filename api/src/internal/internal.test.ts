// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toErrorResponse } from '../errors/errors.js';
import { redact } from './redact.js';
import { tokenMatches } from './token.js';

test('service token: exact match only, and an unset token matches nothing', () => {
  const token = 't'.repeat(40);
  assert.equal(tokenMatches(token, token), true);
  assert.equal(tokenMatches(token + 'x', token), false);
  assert.equal(tokenMatches('', token), false);
  assert.equal(tokenMatches(undefined, token), false);
  assert.equal(tokenMatches(['a'], token), false);
  assert.equal(tokenMatches('', ''), false); // no token configured: closed, even to an empty header
  assert.equal(tokenMatches(token, ''), false);
});

test('redact masks secret-looking keys at any depth and cuts long strings', () => {
  const out = redact({ q: 'x'.repeat(600), auth: { Authorization: 'Bearer abc', apiKey: 'k', fine: 1 }, list: [{ password: 'p' }] }) as { q: string; auth: Record<string, unknown>; list: Record<string, unknown>[] };
  assert.equal(out.q.length, 501);
  assert.equal(out.auth.Authorization, '[redacted]');
  assert.equal(out.auth.apiKey, '[redacted]');
  assert.equal(out.auth.fine, 1);
  assert.equal(out.list[0].password, '[redacted]');
});

test('database reference and format errors become 400s, other database errors stay 500', () => {
  const pg = (code: string) => Object.assign(new Error('insert or update violates foreign key constraint "steps_run_id_fkey"'), { code });
  const fk = toErrorResponse(pg('23503'));
  assert.equal(fk.status, 400);
  assert.equal(fk.body.code, 'REFERENCE_NOT_FOUND');
  assert.equal(JSON.stringify(fk.body).includes('steps_run_id_fkey'), false);
  assert.equal(toErrorResponse(pg('22P02')).status, 400);
  assert.equal(toErrorResponse(pg('42P01')).status, 500);
});
