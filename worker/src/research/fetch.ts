import dns from 'node:dns';
import https from 'node:https';
import { isIP } from 'node:net';

// The allowlisted fetcher behind `web_fetch` (docs/security.md, T4). It is not an open browser:
//  - https only, the default port only, and the host must be on the owner's list (or a subdomain of an entry);
//  - private, loopback, link-local and other non-public addresses are refused, checked when the connection is made
//    (so a name that changes its answer after the check does not help) and again for every redirect;
//  - redirects are followed by hand, up to three, each one checked like the first request;
//  - no cookies, no credentials, a size cap and a time cap.

export interface FetchResult {
  url: string; // the final address, after redirects
  status: number;
  contentType: string;
  title?: string;
  text: string;
  truncated: boolean;
  retrievedAt: string;
}

export interface RawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
  truncated: boolean;
}
export type Transport = (url: URL, o: { timeoutMs: number; maxBytes: number }) => Promise<RawResponse>;

export interface FetchOptions {
  hosts: string[];
  maxBytes?: number; // default 1 MB
  maxChars?: number; // text returned to the model, default 20,000
  timeoutMs?: number; // whole request, default 10 s
  maxRedirects?: number; // default 3
  transport?: Transport; // test hook
}

export function parseHosts(list: string | undefined): string[] {
  return (list ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase().replace(/^\*?\./, ''))
    .filter(Boolean);
}

export function hostAllowed(host: string, hosts: string[]): boolean {
  const h = host.toLowerCase();
  return hosts.some((a) => h === a || h.endsWith('.' + a));
}

const v4Private = ([a, b, c]: number[]): boolean =>
  a === 0 || a === 10 || a === 127 || a >= 224 || // this network, private, loopback, multicast and reserved
  (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
  (a === 169 && b === 254) || // link-local, including cloud metadata
  (a === 172 && b >= 16 && b <= 31) ||
  (a === 192 && b === 168) ||
  (a === 192 && b === 0 && (c === 0 || c === 2)) || // IETF and documentation ranges
  (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || // benchmarking and documentation
  (a === 203 && b === 0 && c === 113);

/** Expand an IPv6 address to eight 16-bit groups. Handles `::` and a trailing dotted IPv4. */
function expandV6(ip: string): number[] {
  let s = ip.split('%')[0]; // drop a zone id
  const dotted = s.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) s = s.slice(0, dotted.index) + ((+dotted[1] << 8) | +dotted[2]).toString(16) + ':' + ((+dotted[3] << 8) | +dotted[4]).toString(16);
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = tail === undefined ? [] : tail ? tail.split(':') : [];
  const fill = tail === undefined ? [] : Array(8 - h.length - t.length).fill('0');
  return [...h, ...fill, ...t].map((x) => parseInt(x || '0', 16));
}

/** True for anything that is not a public unicast address. A string that is not an IP counts as private (refused). */
export function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return v4Private(ip.split('.').map(Number));
  if (kind !== 6) return true;
  const g = expandV6(ip);
  const embedded = (hi: number, lo: number) => v4Private([hi >> 8, hi & 255, lo >> 8, lo & 255]);
  if (g.every((x) => x === 0) || (g.slice(0, 7).every((x) => x === 0) && g[7] === 1)) return true; // :: and ::1
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return embedded(g[6], g[7]); // v4-mapped, v4-compatible
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return embedded(g[6], g[7]); // NAT64
  if (g[0] === 0x2002) return embedded(g[1], g[2]); // 6to4
  if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8)) return true; // Teredo, documentation
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xff00) === 0xff00; // unique-local, link-local, multicast
}

/** Resolves the name and refuses private answers, so the address that is connected to is the address that was checked. */
export function guardedLookup(hostname: string, options: dns.LookupOptions, cb: (err: Error | null, address?: any, family?: number) => void): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err);
    const list = addrs as dns.LookupAddress[];
    if (!list.length || list.some((a) => isPrivateIp(a.address))) return cb(new Error(`Refused: ${hostname} resolves to a private or reserved address`));
    if (options.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

const httpsTransport: Transport = (url, { timeoutMs, maxBytes }) =>
  new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'GET',
        lookup: guardedLookup as never,
        signal: AbortSignal.timeout(timeoutMs),
        // A generic client name, with no contact details. Plain bodies only, so nothing has to be decompressed.
        headers: { 'user-agent': 'ai-studio-research/1.0', accept: 'text/html,text/plain,application/json,application/xml;q=0.9', 'accept-encoding': 'identity' },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        res.on('data', (c: Buffer) => {
          if (size + c.length > maxBytes) {
            chunks.push(c.subarray(0, maxBytes - size));
            size = maxBytes;
            truncated = true;
            res.destroy();
          } else {
            chunks.push(c);
            size += c.length;
          }
        });
        res.on('error', () => {}); // destroying the stream on purpose raises one
        res.on('close', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks), truncated }));
      },
    );
    req.on('error', reject);
    req.end();
  });

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });

/** Readable text from HTML: scripts, styles and markup removed, block ends turned into line breaks. */
export function htmlToText(html: string): { title?: string; text: string } {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const text = decode(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<\/(p|div|section|article|li|tr|h[1-6]|ul|ol|table|pre|blockquote)\s*>|<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title: title ? decode(title).replace(/\s+/g, ' ').trim().slice(0, 200) : undefined, text };
}

const TEXTUAL = /^(text\/|application\/(json|xml|xhtml\+xml)|application\/[\w.+-]+\+(json|xml))/i;

export async function safeFetch(raw: string, o: FetchOptions): Promise<FetchResult> {
  const transport = o.transport ?? httpsTransport;
  const maxBytes = o.maxBytes ?? 1_000_000;
  const maxRedirects = o.maxRedirects ?? 3;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Not a valid URL');
  }
  for (let hop = 0; ; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (url.protocol !== 'https:') throw new Error('Only https addresses can be fetched');
    if (url.port && url.port !== '443') throw new Error('Only the default https port is allowed');
    if (url.username || url.password) throw new Error('Addresses with credentials are refused');
    if (isIP(host) && isPrivateIp(host)) throw new Error('Refused: private or reserved address');
    if (!hostAllowed(host, o.hosts)) throw new Error(`Host "${host}" is not on the allowed list. Use web_search for it instead, or ask the owner to add it`);

    const res = await transport(url, { timeoutMs: o.timeoutMs ?? 10_000, maxBytes });
    const location = res.headers.location;
    if ([301, 302, 303, 307, 308].includes(res.status) && typeof location === 'string') {
      if (hop >= maxRedirects) throw new Error('Too many redirects');
      url = new URL(location, url); // checked like a new request on the next turn of the loop
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new Error(`The page answered HTTP ${res.status}`);
    const contentType = String(res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!TEXTUAL.test(contentType)) throw new Error(`Not a text page (${contentType || 'no content type'})`);

    const body = res.body.toString('utf8');
    const page = /html/.test(contentType) ? htmlToText(body) : { title: undefined, text: body.trim() };
    const maxChars = o.maxChars ?? 20_000;
    return {
      url: url.href,
      status: res.status,
      contentType,
      title: page.title,
      text: page.text.slice(0, maxChars),
      truncated: res.truncated || page.text.length > maxChars,
      retrievedAt: new Date().toISOString(),
    };
  }
}
