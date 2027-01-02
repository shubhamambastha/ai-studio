// vidIQ's MCP server, read-only (docs/integrations.md). Behind the agents' `vidiq_keywords`, `vidiq_outliers` and `vidiq_title_score`, and the test in Settings.
// Only the four tools named here can be called: vidIQ's server also has paid generation and writes, which no agent may reach.
// A research call costs 5 credits of the owner's monthly plan, so each run has a budget and answers are cached for a day, in memory only.
import { z } from 'zod';

const MCP_URL = 'https://mcp.vidiq.com/mcp';
const PROTOCOL = '2025-06-18';
const CALL_CREDITS = 5; // vidIQ's tool descriptions, read 2027-01-01
const DEFAULT_LIMIT = 15;
const TTL_MS = 24 * 3600 * 1000;
const MAX_CHARS = 20_000; // what one answer may add to an agent's prompt

export interface VidiqEnv {
  apiKey: string;
  limitCredits?: number; // per run, default 15
  fetchImpl?: typeof fetch;
  now?: () => number;
}

// The same limits as the worker's tools.
const keyword = z.string().trim().min(2).max(150);
export const vidiqInput = z.discriminatedUnion('tool', [
  z.object({ tool: z.literal('keywords'), keyword, mode: z.enum(['research', 'questions', 'rising']).default('research') }),
  z.object({ tool: z.literal('outliers'), keyword, contentType: z.enum(['long', 'short']).default('long') }),
  z.object({ tool: z.literal('title_score'), title: z.string().trim().min(1).max(200), contentType: z.enum(['long', 'short']).default('long') }),
]);
export type VidiqInput = z.infer<typeof vidiqInput>;

export class VidiqAuthError extends Error {}

// ponytail: in-memory, like youtube.ts, so an API restart forgets both. Move to Redis if restarts waste credits.
const used = new Map<string, number>();
const cache = new Map<string, { at: number; text: string }>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON-RPC replies, read field by field
type Json = any;

/** The reply to request `id`, from a plain JSON body or from an event stream. */
export function parseReply(contentType: string, body: string, id: number): Json {
  if (!contentType.includes('text/event-stream')) return JSON.parse(body);
  for (const event of body.split(/\r?\n\r?\n/)) {
    const data = event.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
    if (!data) continue;
    const m: Json = JSON.parse(data);
    if (m.id === id) return m; // anything else is a progress note
  }
  throw new Error('vidIQ sent no answer');
}

/** One MCP tool call: the handshake, then the call. Returns the tool's text. */
async function callTool(e: VidiqEnv, name: string, args: object): Promise<string> {
  let session: string | null = null;
  const send = async (id: number | undefined, method: string, params?: object): Promise<Json> => {
    const res = await (e.fetchImpl ?? fetch)(MCP_URL, {
      method: 'POST',
      redirect: 'error', // the key goes to vidIQ and nowhere else
      signal: AbortSignal.timeout(45_000),
      headers: {
        authorization: `Bearer ${e.apiKey}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream',
        ...(method === 'initialize' ? {} : { 'mcp-protocol-version': PROTOCOL }),
        ...(session ? { 'mcp-session-id': session } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    if (res.status === 401 || res.status === 403) throw new VidiqAuthError('vidIQ refused the API key. Create a new one in vidIQ and set VIDIQ_API_KEY');
    if (!res.ok) throw new Error(`vidIQ answered ${res.status}`);
    session ??= res.headers.get('mcp-session-id');
    if (id === undefined) return undefined; // a notification has no answer
    const m = parseReply(res.headers.get('content-type') ?? '', await res.text(), id);
    if (m.error) throw new Error(`vidIQ: ${String(m.error.message ?? 'request failed').slice(0, 300)}`);
    return m.result;
  };

  await send(1, 'initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'self-hosted-studio', version: '1.0.0' } });
  await send(undefined, 'notifications/initialized');
  const r = await send(2, 'tools/call', { name, arguments: args });
  const text = (r?.content ?? []).filter((c: Json) => c.type === 'text').map((c: Json) => c.text).join('\n')
    || (r?.structuredContent ? JSON.stringify(r.structuredContent) : '');
  if (r?.isError) throw new Error(`vidIQ: ${text.slice(0, 300) || 'the tool failed'}`);
  return text;
}

function toolCall(i: VidiqInput): [string, object] {
  if (i.tool === 'outliers') return ['vidiq_outliers', { keyword: i.keyword, contentType: i.contentType, limit: 10 }];
  if (i.tool === 'title_score') return ['vidiq_score_title', { title: i.title, type: i.contentType }];
  // "rising" takes a niche, not a seed keyword.
  return ['vidiq_keyword_research', { mode: i.mode, [i.mode === 'rising' ? 'niche' : 'keyword']: i.keyword, limit: 20 }];
}

export async function vidiqRead(e: VidiqEnv, runId: string, input: VidiqInput) {
  const [name, args] = toolCall(input);
  const key = JSON.stringify([name, args]).toLowerCase();
  const now = (e.now ?? Date.now)();
  const limit = e.limitCredits ?? DEFAULT_LIMIT;
  let hit = cache.get(key);
  if (!hit || now - hit.at >= TTL_MS) {
    const spent = used.get(runId) ?? 0;
    if (spent + CALL_CREDITS > limit) throw new Error(`The vidIQ credit budget for this run is used up (${spent} of ${limit} credits). Work with what you have and report the rest as a gap`);
    if (used.size > 500) used.delete(used.keys().next().value!); // runs are short-lived: forget the oldest
    used.set(runId, spent + CALL_CREDITS); // before the call, so two at once can't both pass
    hit = { at: now, text: await callTool(e, name, args) };
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    cache.set(key, hit);
  }
  return {
    source: 'vidIQ', untrusted: true, data: hit.text.slice(0, MAX_CHARS), truncated: hit.text.length > MAX_CHARS,
    retrievedAt: new Date(hit.at).toISOString(), creditsUsedThisRun: used.get(runId) ?? 0, creditLimit: limit,
  };
}

/** Credits left on the plan. Free, so it is also how Settings tests the key. */
export async function vidiqBalance(e: VidiqEnv): Promise<number | 'unlimited'> {
  const text = await callTool(e, 'vidiq_balance', {});
  const b: Json = JSON.parse(text);
  if (b.type === 'unlimited') return 'unlimited';
  if (typeof b.totalCredits !== 'number') throw new Error('vidIQ sent a balance this version cannot read');
  return b.totalCredits;
}
