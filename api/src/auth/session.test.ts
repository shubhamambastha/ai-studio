// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SESSION_TTL_SECONDS, signSession, verifySession } from './session.js';

const secret = 's'.repeat(32);

test('session token: valid, tampered, wrong secret, expired', () => {
  const token = signSession(secret);
  assert.equal(verifySession(token, secret), true);
  assert.equal(verifySession(token + 'x', secret), false);
  assert.equal(verifySession(token, 't'.repeat(32)), false);
  assert.equal(verifySession('garbage', secret), false);
  const [body, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'owner', exp: 9e12 })).toString('base64url');
  assert.equal(verifySession(`${forged}.${sig}`, secret), false);
  assert.ok(body);
  assert.equal(verifySession(token, secret, Date.now() + (SESSION_TTL_SECONDS + 1) * 1000), false);
});
