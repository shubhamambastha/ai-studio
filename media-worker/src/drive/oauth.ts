import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

export const SCOPES = ['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/drive.file'];

/**
 * The one-time consent flow, run on your laptop (docs/build/08, step 1 and 2). Loopback redirect with PKCE: Google sends
 * the browser back to a port on this machine, and nothing else ever sees the code. Returns the refresh token.
 */
export async function authorize(o: {
  clientId: string;
  clientSecret: string;
  /** Called with the consent URL. The script prints it; a test follows the redirect itself. */
  onUrl: (url: string) => void | Promise<void>;
  authUrl?: string;
  tokenUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): Promise<string> {
  const f = o.fetch ?? fetch;
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(16).toString('hex');
  const server = createServer();
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const redirect = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const code = new Promise<string>((ok, bad) => {
    const timer = setTimeout(() => bad(new Error('no answer from the browser')), o.timeoutMs ?? 300_000);
    server.on('request', (req, res) => {
      const q = new URL(req.url ?? '/', redirect).searchParams;
      const err = q.get('error');
      const good = !err && q.get('state') === state && q.get('code');
      res.writeHead(good ? 200 : 400, { 'content-type': 'text/plain' }).end(good ? 'Done. You can close this tab.' : 'Not accepted. Go back to the terminal.');
      if (req.url === '/favicon.ico') return;
      clearTimeout(timer);
      good ? ok(q.get('code')!) : bad(new Error(err ? `Google said: ${err}` : 'the redirect had a wrong state or no code'));
    });
  });
  code.catch(() => {}); // handled below; stops an early rejection from being reported as unhandled

  try {
    const url = new URL(o.authUrl ?? 'https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: o.clientId,
      redirect_uri: redirect,
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent', // without it Google omits the refresh token on a repeat grant
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    await o.onUrl(url.toString());

    const res = await f(o.tokenUrl ?? 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: await code, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }),
    });
    const j = (await res.json().catch(() => ({}))) as { refresh_token?: string; error?: string; error_description?: string };
    if (!res.ok) throw new Error(`token exchange failed: ${j.error ?? res.status} ${j.error_description ?? ''}`.trim());
    if (!j.refresh_token) throw new Error('Google returned no refresh token. Remove the app at myaccount.google.com/permissions and run this again');
    return j.refresh_token;
  } finally {
    server.close();
  }
}
