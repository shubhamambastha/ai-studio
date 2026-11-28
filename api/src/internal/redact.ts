// The worker redacts tool inputs before it sends them. This does it again at the trust boundary.
const SECRET_KEY = /key|token|secret|password|authorization/i;

export function redact(v: unknown): unknown {
  if (typeof v === 'string') return v.length > 500 ? v.slice(0, 500) + '…' : v;
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) ? '[redacted]' : redact(x)]));
  }
  return v;
}
