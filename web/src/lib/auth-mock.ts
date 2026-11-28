// MOCK: stands in for POST /auth/login until the API client and real login exist (Part 5, Steps 2-3).
// It accepts any password of 8+ characters so the screen's states can be exercised. It checks nothing real.
export const MAX_ATTEMPTS = 5;
export const LOCKOUT_SECONDS = 300;

export async function mockLogin(password: string): Promise<{ ok: boolean }> {
  await new Promise((r) => setTimeout(r, 300));
  return { ok: password.length >= 8 };
}

// Only allow same-site paths, so ?next= can't send the owner to another site.
export const safeNext = (next?: string) => (next && /^\/(?!\/|\\)/.test(next) ? next : "/");
