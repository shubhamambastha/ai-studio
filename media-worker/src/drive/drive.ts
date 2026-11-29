import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UnrecoverableError } from 'bullmq';
import { TimeoutError, type Deadline } from '../exec.js';
import { inPath } from '../jobs.js';
import type { DriveCredentials } from './credentials.js';

/**
 * The Drive side of docs/build/08-google-drive.md: list, intake and deliver, straight to the Drive API (no n8n).
 * Access stops at two folders from the configuration. Nothing here reads or writes anywhere else on the account.
 */

export interface DriveFile { id: string; name: string; mimeType: string; size: number; md5: string; modifiedTime: string }
export interface IntakeResult extends DriveFile { /** Relative to the NAS mount. The file name is plain ASCII, `name` keeps the real one. */ path: string; sha256: string; bytes: number }
export interface DeliverResult { driveFileId: string; name: string; link: string | null; bytes: number; md5: string; sha256: string; alreadyDelivered: boolean }
export interface RunCtx { deadline: Deadline; progress: (fraction: number) => void }
export type Health = 'healthy' | 'needs_reauth';

/** The refresh token no longer works. Running the job again cannot fix it, so BullMQ must not retry. */
export class ReauthError extends UnrecoverableError {}

export class DriveError extends Error {
  constructor(message: string, public status: number, /** True while a retry could still work. `call` gives up with false. */ public retryable = false) {
    super(message);
  }
}

export interface DriveConfig {
  /** Read on every token refresh, so a replaced credential file works without a restart. */
  credentials: () => Promise<DriveCredentials>;
  footageFolderId?: string;
  deliveryFolderId?: string;
  /** Called when the state changes: `needs_reauth` when Google rejects the refresh token, `healthy` when a refresh works again. */
  onHealth?: (health: Health, reason?: string) => Promise<void>;
  fetch?: typeof fetch;
  apiBase?: string;
  tokenUrl?: string;
  /** Tests replace these. */
  sleep?: (ms: number) => Promise<void>;
  maxAttempts?: number;
  backoffMs?: number;
  /** Bytes per upload request. Must be a multiple of 256 KiB. */
  chunkBytes?: number;
}

const FIELDS = 'id,name,mimeType,size,md5Checksum,modifiedTime,parents';
const NATIVE = 'application/vnd.google-apps.'; // folders, shortcuts, Docs, Sheets: not video files, so skipped
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'sharingRateLimitExceeded']);
const MIME: Record<string, string> = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.jpg': 'image/jpeg', '.png': 'image/png', '.srt': 'application/x-subrip' };

/** Drive's own name, cut down to what the NAS jobs accept. The real name stays in the result. */
export const safeName = (name: string) => name.replace(/[^\w.@+() -]/g, '_').slice(-120).replace(/^[^\w]/, '_');

/** A file as the Drive API returns it (only the fields asked for in FIELDS). */
interface Raw { id: string; name: string; mimeType: string; size?: string; md5Checksum?: string; modifiedTime: string; parents?: string[]; webViewLink?: string }

const toFile = (f: Raw): DriveFile => ({ id: f.id, name: f.name, mimeType: f.mimeType, size: Number(f.size), md5: f.md5Checksum!, modifiedTime: f.modifiedTime });

async function hashFile(file: string) {
  const [md5, sha] = [createHash('md5'), createHash('sha256')];
  let bytes = 0;
  for await (const d of createReadStream(file)) {
    md5.update(d);
    sha.update(d);
    bytes += d.length;
  }
  return { md5: md5.digest('hex'), sha256: sha.digest('hex'), bytes };
}

const sizeOf = (f: string) => stat(f).then((s) => s.size, () => 0);

export class DriveStorage {
  private access?: { value: string; expires: number };
  private health?: Health;
  private readonly f: typeof fetch;
  private readonly api: string;
  private readonly tokenUrl: string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly maxAttempts: number;
  private readonly backoff: number;
  private readonly chunk: number;

  constructor(private c: DriveConfig) {
    this.f = c.fetch ?? fetch;
    this.api = c.apiBase ?? 'https://www.googleapis.com';
    this.tokenUrl = c.tokenUrl ?? 'https://oauth2.googleapis.com/token';
    this.sleep = c.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.maxAttempts = c.maxAttempts ?? 6;
    this.backoff = c.backoffMs ?? 1000;
    this.chunk = c.chunkBytes ?? 8 * 1024 * 1024;
  }

  // ---- access ----------------------------------------------------------------------------------------------------

  private async report(h: Health, reason?: string) {
    if (this.health === h) return;
    await this.c.onHealth?.(h, reason).then(() => void (this.health = h), () => {}); // not recorded as sent if the API was down: the next token tries again
  }

  private async token(dl: Deadline): Promise<string> {
    if (this.access && this.access.expires > Date.now() + 60_000) return this.access.value;
    const c = await this.c.credentials();
    const res = await this.f(this.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' }),
      signal: AbortSignal.timeout(Math.max(1, dl.at - Date.now())),
    });
    const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
    if (!res.ok || !j.access_token) {
      if (j.error === 'invalid_grant' || j.error === 'invalid_client') {
        const why = `Google rejected the refresh token (${j.error}). Reauthorize Google Drive`;
        await this.report('needs_reauth', why);
        throw new ReauthError(why);
      }
      throw new DriveError(`token endpoint answered ${res.status}${j.error ? ` ${j.error}` : ''}`, res.status, res.status === 429 || res.status >= 500);
    }
    this.access = { value: j.access_token, expires: Date.now() + (j.expires_in ?? 3600) * 1000 };
    await this.report('healthy');
    return this.access.value;
  }

  /**
   * One request, with the retry rules in one place. 429, 5xx and 403 with a rate-limit reason back off (doubling, plus
   * jitter, or Retry-After when Google gives it) and stop after `maxAttempts` with a DriveError. Any other error
   * throws at once. `auto: false` is for upload requests: those must be resumed from the server's offset, not repeated.
   */
  private async call(url: string, init: RequestInit, dl: Deadline, auto = true): Promise<Response> {
    const abs = url.startsWith('http') ? url : this.api + url;
    let refreshed = false;
    for (let attempt = 1; ; attempt++) {
      let res: Response | undefined;
      let failure: DriveError | undefined;
      try {
        const headers = { ...(init.headers as Record<string, string>), authorization: `Bearer ${await this.token(dl)}` };
        res = await this.f(abs, { ...init, headers, signal: AbortSignal.timeout(Math.max(1, dl.at - Date.now())) });
      } catch (e) {
        if (e instanceof ReauthError || e instanceof TimeoutError || (e instanceof DriveError && !e.retryable)) throw e;
        failure = e instanceof DriveError ? e : new DriveError(`network error: ${(e as Error).message}`, 0, true);
      }
      if (Date.now() >= dl.at) throw new TimeoutError('Google Drive', dl.seconds);
      if (res && (res.ok || res.status === 308)) return res;
      if (res?.status === 401 && !refreshed) {
        refreshed = true; // the access token was revoked or expired early: get a new one once
        this.access = undefined;
        await res.body?.cancel();
        attempt--;
        continue;
      }
      let after: number | undefined;
      if (res) {
        const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string; errors?: { reason?: string }[] } };
        const reason = body.error?.errors?.[0]?.reason ?? body.error?.status ?? '';
        const retryable = res.status === 429 || res.status >= 500 || (res.status === 403 && RATE_REASONS.has(reason));
        after = Number(res.headers.get('retry-after')) * 1000 || undefined;
        failure = new DriveError(`Drive answered ${res.status}${reason ? ` ${reason}` : ''}: ${body.error?.message ?? res.statusText}`, res.status, retryable);
      }
      if (!failure!.retryable) throw failure!;
      if (!auto) throw failure!;
      if (attempt >= this.maxAttempts) throw new DriveError(`gave up after ${attempt} attempts: ${failure!.message}`, failure!.status, false);
      await this.sleep(Math.max(after ?? 0, this.backoff * 2 ** (attempt - 1)) + Math.random() * 250); // ponytail: the cap is the attempt count, add a max delay if Retry-After ever gets long
    }
  }

  private json = async <T>(url: string, dl: Deadline, init: RequestInit = {}) => (await this.call(url, init, dl)).json() as Promise<T>;

  // ---- list ------------------------------------------------------------------------------------------------------

  /** Files directly in the footage folder. Folders, shortcuts and Google-native files are skipped, and so is anything Drive returns from elsewhere. */
  async list(folderId: string, dl: Deadline = { at: Date.now() + 300_000, seconds: 300 }): Promise<DriveFile[]> {
    this.only(folderId, this.c.footageFolderId, 'footage');
    const out: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams({ q: `'${folderId}' in parents and trashed = false`, fields: `nextPageToken,files(${FIELDS})`, pageSize: '1000' });
      if (pageToken) q.set('pageToken', pageToken);
      const j = await this.json<{ files: Raw[]; nextPageToken?: string }>(`/drive/v3/files?${q}`, dl);
      for (const f of j.files) if (!f.mimeType.startsWith(NATIVE) && f.md5Checksum && f.parents?.includes(folderId)) out.push(toFile(f));
      pageToken = j.nextPageToken;
    } while (pageToken);
    return out;
  }

  private only(asked: string, configured: string | undefined, what: string) {
    if (!configured) throw new UnrecoverableError(`the ${what} folder is not configured`);
    if (asked !== configured) throw new UnrecoverableError(`${asked} is not the configured ${what} folder`);
  }

  // ---- intake ----------------------------------------------------------------------------------------------------

  /**
   * Download one footage file into `staging/<id>-<md5>/`, check Drive's MD5, hash it with SHA-256. The folder name is
   * the idempotency key (file ID plus checksum): a second call finds the finished file and downloads nothing. If the file
   * changes on Drive its MD5 changes, so the new version gets its own folder.
   */
  async intake(fileId: string, root: string, run: RunCtx): Promise<IntakeResult> {
    const meta = await this.json<Raw>(`/drive/v3/files/${fileId}?fields=${FIELDS}`, run.deadline);
    if (!this.c.footageFolderId || !meta.parents?.includes(this.c.footageFolderId)) throw new UnrecoverableError(`${fileId} is not in the configured footage folder`);
    if (meta.mimeType.startsWith(NATIVE) || !meta.md5Checksum) throw new UnrecoverableError(`${fileId} is not a video file (${meta.mimeType})`);
    const file = toFile(meta);
    if (!file.size) throw new UnrecoverableError(`${fileId} is empty`);

    const dir = `staging/${file.id}-${file.md5}`;
    const path = `${dir}/${safeName(file.name)}`;
    const done = join(root, dir, 'intake.json');
    const have = await readFile(done, 'utf8').then((t) => JSON.parse(t) as IntakeResult, () => null);
    if (have) return have;

    await mkdir(join(root, dir), { recursive: true });
    const part = join(root, `${path}.part`);
    await this.download(file, part, run);

    const h = await hashFile(part);
    if (h.md5 !== file.md5 || h.bytes !== file.size) {
      await rm(part, { force: true }); // a bad copy must not be resumed
      throw new DriveError(`downloaded ${file.name} does not match Drive (md5 ${h.md5} vs ${file.md5}, ${h.bytes} vs ${file.size} bytes)`, 0, false);
    }
    await rename(part, join(root, path));
    const result: IntakeResult = { ...file, path, sha256: h.sha256, bytes: h.bytes };
    await writeFile(done, JSON.stringify(result)); // written last: its presence means the file is complete and verified
    return result;
  }

  /** Resumable download: after a drop, ask for the rest with a Range header. Attempts count only failures that made no progress. */
  private async download(file: DriveFile, part: string, run: RunCtx) {
    let stuck = 0;
    for (;;) {
      let have = await sizeOf(part);
      if (have > file.size) await truncate(part, (have = 0));
      if (have === file.size) return;
      try {
        const res = await this.call(`/drive/v3/files/${file.id}?alt=media`, { headers: have ? { range: `bytes=${have}-` } : {} }, run.deadline);
        let got = res.status === 206 ? have : 0; // 200 means the server ignored Range and is sending everything
        await pipeline(
          Readable.fromWeb(res.body as never),
          async function* (src) {
            for await (const c of src as AsyncIterable<Buffer>) {
              got += c.length;
              run.progress(Math.min(1, got / file.size));
              yield c;
            }
          },
          createWriteStream(part, { flags: res.status === 206 ? 'a' : 'w' }),
        );
      } catch (e) {
        if (e instanceof DriveError && !e.retryable) throw e;
        if (e instanceof ReauthError || e instanceof TimeoutError || e instanceof UnrecoverableError) throw e;
        if (Date.now() >= run.deadline.at) throw new TimeoutError('Google Drive', run.deadline.seconds);
        stuck = (await sizeOf(part)) > have ? 0 : stuck + 1;
        if (stuck >= this.maxAttempts) throw new DriveError(`download stopped after ${stuck} attempts with no progress: ${(e as Error).message}`, 0, false);
        await this.sleep(this.backoff * 2 ** stuck);
      }
    }
  }

  // ---- delivery --------------------------------------------------------------------------------------------------

  /**
   * Upload `renders/...` to the delivery folder as a resumable upload. The SHA-256 is stored on the Drive file
   * (appProperties), and a second call with the same content finds it there and uploads nothing.
   * ponytail: the check and the upload are not atomic. The consumer runs one job at a time, so that holds. Add a lock if it ever runs two.
   */
  async deliver(rel: string, deliveryFolderId: string, root: string, run: RunCtx): Promise<DeliverResult> {
    this.only(deliveryFolderId, this.c.deliveryFolderId, 'delivery');
    if (!rel.startsWith('renders/')) throw new UnrecoverableError(`only renders/ can be delivered: ${rel}`);
    const file = await inPath(root, rel);
    const h = await hashFile(file);
    if (h.bytes === 0) throw new UnrecoverableError(`${rel} is empty`);
    const name = basename(rel);

    const q = new URLSearchParams({ q: `'${deliveryFolderId}' in parents and trashed = false and appProperties has { key='aistudio_sha256' and value='${h.sha256}' }`, fields: 'files(id,name,webViewLink,md5Checksum)' });
    const found = (await this.json<{ files: Raw[] }>(`/drive/v3/files?${q}`, run.deadline)).files[0];
    const base = { name, bytes: h.bytes, md5: h.md5, sha256: h.sha256 };
    if (found) return { ...base, driveFileId: found.id, link: found.webViewLink ?? null, alreadyDelivered: true };

    const up = await this.upload(file, h.bytes, { name, parents: [deliveryFolderId], appProperties: { aistudio_sha256: h.sha256 } }, MIME[name.slice(name.lastIndexOf('.')).toLowerCase()] ?? 'application/octet-stream', run);
    if (up.md5Checksum !== h.md5) {
      await this.call(`/drive/v3/files/${up.id}`, { method: 'DELETE' }, run.deadline).catch(() => {}); // a corrupt copy must not be found as "already delivered"
      throw new DriveError(`Drive's copy of ${name} does not match (md5 ${up.md5Checksum} vs ${h.md5})`, 0, false);
    }
    return { ...base, driveFileId: up.id, link: up.webViewLink ?? null, alreadyDelivered: false };
  }

  private async upload(file: string, total: number, meta: object, mime: string, run: RunCtx): Promise<Raw & { md5Checksum: string }> {
    const start = async () => {
      const res = await this.call(
        '/upload/drive/v3/files?uploadType=resumable&fields=id,name,md5Checksum,webViewLink',
        { method: 'POST', headers: { 'content-type': 'application/json', 'x-upload-content-type': mime, 'x-upload-content-length': String(total) }, body: JSON.stringify(meta) },
        run.deadline,
      );
      const loc = res.headers.get('location');
      if (!loc) throw new DriveError('Drive returned no upload session', res.status, false);
      return loc;
    };
    const next = (r: Response) => (r.headers.get('range') ? Number(r.headers.get('range')!.split('-')[1]) + 1 : 0); // "bytes=0-N" means N+1 bytes are saved
    const fh = await open(file);
    try {
      let session = await start();
      let offset = 0;
      let stuck = 0;
      for (;;) {
        try {
          const len = Math.min(this.chunk, total - offset);
          const buf = Buffer.alloc(len);
          await fh.read(buf, 0, len, offset);
          const res = await this.call(session, { method: 'PUT', headers: { 'content-range': `bytes ${offset}-${offset + len - 1}/${total}` }, body: buf }, run.deadline, false);
          if (res.ok) return (await res.json()) as Raw & { md5Checksum: string };
          stuck = 0;
          offset = next(res);
          run.progress(offset / total);
        } catch (e) {
          if (!(e instanceof DriveError && e.retryable)) throw e;
          if (++stuck >= this.maxAttempts) throw new DriveError(`upload stopped after ${stuck} attempts with no progress: ${e.message}`, e.status, false);
          await this.sleep(this.backoff * 2 ** stuck);
          // Ask Drive how much it has. 308 says where to continue, 200 means the last chunk had arrived, 404 or 410 means the session is gone.
          const st = await this.call(session, { method: 'PUT', headers: { 'content-range': `bytes */${total}` } }, run.deadline, false).catch((x: DriveError) => x);
          if (st instanceof DriveError) {
            if (st.status === 404 || st.status === 410) {
              session = await start();
              offset = 0;
            } else if (!st.retryable) throw st;
          } else if (st.ok) return (await st.json()) as Raw & { md5Checksum: string };
          else offset = next(st);
        }
      }
    } finally {
      await fh.close();
    }
  }

  /** Makes a folder this app owns. `drive.file` can only write into folders the app made or was handed, so setup creates the delivery folder this way. */
  async createFolder(name: string, dl: Deadline = { at: Date.now() + 60_000, seconds: 60 }): Promise<string> {
    const j = await this.json<{ id: string }>('/drive/v3/files?fields=id', dl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: `${NATIVE}folder` }) });
    return j.id;
  }
}
