import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export interface FakeFile { id: string; name: string; mimeType: string; parents: string[]; data: Buffer; appProperties?: Record<string, string> }

const md5 = (b: Buffer) => createHash('md5').update(b).digest('hex');

/**
 * A small stand-in for the Drive API and Google's token endpoint: just the calls the storage module makes, with the
 * parts that matter for the tests (folder queries, Range downloads, resumable upload sessions) done for real, and
 * switches to break things. Responses are plain JSON, so a mistake in the module shows up as a failed assertion.
 */
export class FakeDrive {
  files = new Map<string, FakeFile>();
  base = '';
  refreshWorks = true; // false: the token endpoint answers invalid_grant
  tokenCalls = 0;
  mediaGets: { range?: string }[] = [];
  uploadPuts: string[] = []; // each Content-Range the server saw
  sessionsStarted = 0;
  leakOutsiders = false; // list ignores the folder, as a buggy server might
  cutDownloadAfter?: number; // drop the connection once, after this many bytes of the body
  failures: { match: RegExp; status: number; body?: object; headers?: Record<string, string>; left: number; skip: number }[] = [];
  corruptUploads = false; // store a different byte than the one sent, so Drive's MD5 won't match
  private sessions = new Map<string, { meta: { name: string; parents: string[]; appProperties?: Record<string, string> }; total: number; chunks: Buffer[]; mime: string }>();
  private server!: Server;

  async start() {
    this.server = createServer((req, res) => void this.handle(req, res).catch((e) => res.writeHead(500).end(String(e))));
    await new Promise<void>((ok) => this.server.listen(0, '127.0.0.1', ok));
    this.base = `http://127.0.0.1:${(this.server.address() as { port: number }).port}`;
    return this;
  }
  stop = () => new Promise<void>((ok) => (this.server.closeAllConnections(), this.server.close(() => ok())));

  add(name: string, data: Buffer | string, parents: string[], mimeType = 'video/mp4', id = `id${randomBytes(8).toString('hex')}`) {
    this.files.set(id, { id, name, mimeType, parents, data: Buffer.from(data) });
    return id;
  }
  /** Fail the next `left` requests that match, after letting `skip` matching ones through. */
  failNext = (match: RegExp, status: number, left = 1, body: object = {}, headers: Record<string, string> = {}, skip = 0) => void this.failures.push({ match, status, left, body, headers, skip });
  inFolder = (folder: string) => [...this.files.values()].filter((f) => f.parents.includes(folder));

  private meta(f: FakeFile) {
    const native = f.mimeType.startsWith('application/vnd.google-apps.');
    return { id: f.id, name: f.name, mimeType: f.mimeType, parents: f.parents, modifiedTime: '2026-11-29T10:00:00.000Z', ...(native ? {} : { size: String(f.data.length), md5Checksum: md5(f.data) }), webViewLink: `https://drive.test/file/${f.id}` };
  }

  private async body(req: IncomingMessage) {
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    return Buffer.concat(parts);
  }

  private send(res: ServerResponse, status: number, body?: object, headers: Record<string, string> = {}) {
    res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(body ? JSON.stringify(body) : undefined);
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url!, this.base);
    const key = `${req.method} ${url.pathname}`;
    const fail = this.failures.find((x) => x.left > 0 && x.match.test(key));
    if (fail && fail.skip > 0) fail.skip--;
    else if (fail) {
      fail.left--;
      await this.body(req);
      return this.send(res, fail.status, fail.body, fail.headers);
    }

    if (key === 'POST /token') {
      this.tokenCalls++;
      const form = new URLSearchParams((await this.body(req)).toString());
      if (form.get('grant_type') === 'authorization_code') return this.send(res, 200, { access_token: 'tok', refresh_token: `refresh-for-${form.get('code')}`, expires_in: 3600 });
      if (!this.refreshWorks) return this.send(res, 400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
      return this.send(res, 200, { access_token: `tok-${this.tokenCalls}`, expires_in: 3600 });
    }
    if (!req.headers.authorization?.startsWith('Bearer tok-')) return this.send(res, 401, { error: { message: 'no token' } });

    if (key === 'GET /drive/v3/files') {
      const q = url.searchParams.get('q') ?? '';
      const folder = /'([\w-]+)' in parents/.exec(q)?.[1];
      const sha = /value='([0-9a-f]+)'/.exec(q)?.[1];
      const hits = [...this.files.values()].filter((f) => (this.leakOutsiders || (folder && f.parents.includes(folder))) && (!sha || f.appProperties?.aistudio_sha256 === sha));
      return this.send(res, 200, { files: hits.map((f) => this.meta(f)) });
    }

    const one = /^\/drive\/v3\/files\/([\w-]+)$/.exec(url.pathname);
    if (one && req.method === 'GET') {
      const f = this.files.get(one[1]);
      if (!f) return this.send(res, 404, { error: { message: 'File not found', errors: [{ reason: 'notFound' }] } });
      if (url.searchParams.get('alt') !== 'media') return this.send(res, 200, this.meta(f));
      const range = req.headers.range;
      this.mediaGets.push({ range });
      const from = range ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
      const body = f.data.subarray(from);
      res.writeHead(range ? 206 : 200, { 'content-length': body.length, 'content-type': f.mimeType });
      if (this.cutDownloadAfter !== undefined) {
        const n = this.cutDownloadAfter;
        this.cutDownloadAfter = undefined;
        res.write(body.subarray(0, n)); // then the network drops
        setTimeout(() => res.destroy(), 20);
        return;
      }
      return void res.end(body);
    }
    if (one && req.method === 'DELETE') return this.files.delete(one[1]) ? this.send(res, 204) : this.send(res, 404, { error: { message: 'gone' } });

    if (key === 'POST /drive/v3/files') {
      const m = JSON.parse((await this.body(req)).toString());
      return this.send(res, 200, { id: this.add(m.name, '', [], m.mimeType) });
    }

    if (key === 'POST /upload/drive/v3/files') {
      const meta = JSON.parse((await this.body(req)).toString());
      const sid = randomBytes(6).toString('hex');
      this.sessionsStarted++;
      this.sessions.set(sid, { meta, total: Number(req.headers['x-upload-content-length']), chunks: [], mime: String(req.headers['x-upload-content-type']) });
      return this.send(res, 200, {}, { location: `${this.base}/upload/session/${sid}` });
    }

    const sess = /^\/upload\/session\/(\w+)$/.exec(url.pathname);
    if (sess && req.method === 'PUT') {
      const s = this.sessions.get(sess[1]);
      if (!s) return this.send(res, 404, { error: { message: 'session expired' } });
      const cr = String(req.headers['content-range']);
      this.uploadPuts.push(cr);
      const data = await this.body(req);
      const got = s.chunks.reduce((n, c) => n + c.length, 0);
      const status = () => this.send(res, 308, undefined, got ? { range: `bytes=0-${got - 1}` } : {});
      if (cr.startsWith('bytes */')) return status();
      const start = Number(/bytes (\d+)-/.exec(cr)![1]);
      if (start !== got) return status(); // the client is out of step: tell it where we are
      s.chunks.push(data);
      const now = got + data.length;
      if (now < s.total) return this.send(res, 308, undefined, { range: `bytes=0-${now - 1}` });
      const all = Buffer.concat(s.chunks);
      if (this.corruptUploads) all[0] ^= 0xff;
      const id = this.add(s.meta.name, all, s.meta.parents, s.mime);
      this.files.get(id)!.appProperties = s.meta.appProperties;
      return this.send(res, 200, this.meta(this.files.get(id)!));
    }
    this.send(res, 404, { error: { message: `fake drive has no ${key}` } });
  }
}
