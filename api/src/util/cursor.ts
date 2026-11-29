// An opaque cursor for lists sorted by (created_at desc, id desc). The timestamp stays text, so no precision is lost.
export interface Cursor {
  ts: string;
  id: string;
}

export const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify([c.ts, c.id])).toString('base64url');

/** Returns null for anything that is not a cursor this API made. */
export function decodeCursor(s: string): Cursor | null {
  try {
    const [ts, id] = JSON.parse(Buffer.from(s, 'base64url').toString());
    if (typeof ts !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(ts)) || !/^[0-9a-f-]{36}$/.test(id)) return null;
    return { ts, id };
  } catch {
    return null;
  }
}
