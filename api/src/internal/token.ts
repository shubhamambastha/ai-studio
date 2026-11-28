import { createHash, timingSafeEqual } from 'node:crypto';

// Compares digests, so the comparison takes the same time whatever the lengths and the matching prefix.
// An unset expected token matches nothing: internal endpoints stay closed until INTERNAL_SERVICE_TOKEN is set.
export function tokenMatches(given: unknown, expected: string) {
  if (!expected || typeof given !== 'string') return false;
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
