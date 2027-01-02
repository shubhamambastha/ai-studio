import { createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'session';
export const SESSION_TTL_SECONDS = 7 * 24 * 3600;

// Stateless signed token: `<base64url payload>.<HMAC-SHA256>`.
// ponytail: logout only clears the cookie, a copied token stays valid until it expires.
// Move to a Redis session store (step 7 adds Redis) if server-side revocation matters.
const mac = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url');

export function signSession(secret: string, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ sub: 'owner', exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS })).toString('base64url');
  return `${body}.${mac(body, secret)}`;
}

/** Whether a request's Cookie header carries a valid owner session. */
export function hasSession(header: string | undefined, secret: string) {
  const cookie = header?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  return !!cookie && verifySession(cookie.slice(COOKIE.length + 1), secret);
}

export function verifySession(token: string, secret: string, now = Date.now()) {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const given = Buffer.from(parts[1]);
  const expected = Buffer.from(mac(parts[0], secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  try {
    return JSON.parse(Buffer.from(parts[0], 'base64url').toString()).exp > now / 1000;
  } catch {
    return false;
  }
}
