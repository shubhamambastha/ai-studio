// The backend behind `youtube_read`: the YouTube Data API v3, read-only (docs/integrations.md).
// Quota: every call costs at least 1 unit, and `search.list` costs 100, so it is never used. A channel is read through
// its uploads playlist (channels.list, playlistItems.list, videos.list: 3 units). Each run has a unit budget, and answers are
// cached for a week.

export interface YouTubeEnv {
  apiKey: string;
  runId: string;
  limitUnits?: number; // per run, default 100
  fetchImpl?: typeof fetch;
  now?: () => number;
}

const DEFAULT_LIMIT = 100;
const TTL_MS = 7 * 24 * 3600 * 1000;
// ponytail: in-memory, so a worker restart forgets both. Move to Redis if restarts make the quota hard to hold.
const used = new Map<string, number>();
const cache = new Map<string, { at: number; value: any }>();

export type ChannelRef = { forHandle: string } | { id: string };

export function parseChannelRef(s: string): ChannelRef | null {
  const t = s.trim();
  if (/^@[\w.-]{3,100}$/.test(t)) return { forHandle: t };
  if (/^UC[\w-]{22}$/.test(t)) return { id: t };
  try {
    const u = new URL(t);
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
    const handle = u.pathname.match(/^\/(@[\w.-]{3,100})/)?.[1];
    if (handle) return { forHandle: handle };
    const id = u.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1];
    if (id) return { id };
  } catch {
    // not a URL
  }
  return null;
}

export function parseVideoId(s: string): string | null {
  const t = s.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1).match(/^[\w-]{11}$/)?.[0] ?? null;
    if (host === 'youtube.com') return u.searchParams.get('v')?.match(/^[\w-]{11}$/)?.[0] ?? u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/)?.[1] ?? null;
  } catch {
    // not a URL
  }
  return null;
}

/** ISO 8601 duration ("PT1H2M3S", "P1DT5M") in seconds. */
export function durationSeconds(iso: string): number | undefined {
  const m = iso.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0) : undefined;
}

export const unitsUsed = (runId: string) => used.get(runId) ?? 0;

async function api(e: YouTubeEnv, path: string, params: Record<string, string>): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const key = `${path}?${qs}`;
  const now = (e.now ?? Date.now)();
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value;

  const spent = used.get(e.runId) ?? 0;
  const limit = e.limitUnits ?? DEFAULT_LIMIT;
  if (spent + 1 > limit) throw new Error(`The YouTube quota budget for this run is used up (${spent} of ${limit} units). Report what you could not read as a gap`);
  if (used.size > 500) used.delete(used.keys().next().value!); // runs are short-lived: forget the oldest
  used.set(e.runId, spent + 1);

  // The key goes in the query string, as Google documents. It is never logged and never echoed in an error.
  const res = await (e.fetchImpl ?? fetch)(`https://www.googleapis.com/youtube/v3/${path}?${qs}&key=${encodeURIComponent(e.apiKey)}`, { signal: AbortSignal.timeout(15_000) });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`YouTube API ${res.status}: ${String(body?.error?.message ?? 'request failed').slice(0, 200)}`);
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: now, value: body });
  return body;
}

const num = (v: unknown) => (v === undefined || v === null ? undefined : Number(v));

function videoRow(v: any) {
  return {
    id: v.id as string,
    url: `https://www.youtube.com/watch?v=${v.id}`,
    title: v.snippet?.title,
    channelTitle: v.snippet?.channelTitle,
    publishedAt: v.snippet?.publishedAt,
    durationSeconds: v.contentDetails?.duration ? durationSeconds(v.contentDetails.duration) : undefined,
    viewCount: num(v.statistics?.viewCount),
    likeCount: num(v.statistics?.likeCount),
    commentCount: num(v.statistics?.commentCount),
    description: String(v.snippet?.description ?? '').slice(0, 300),
  };
}

async function videosById(e: YouTubeEnv, ids: string[]) {
  const r = await api(e, 'videos', { part: 'snippet,contentDetails,statistics', id: ids.join(','), maxResults: String(ids.length) });
  const rows = (r.items ?? []).map(videoRow);
  return { videos: rows, unavailable: ids.filter((id) => !rows.some((v: { id: string }) => v.id === id)) };
}

export interface YouTubeInput {
  channel?: string;
  videos?: string[];
  maxVideos?: number;
}

export async function youtubeRead(e: YouTubeEnv, input: YouTubeInput) {
  const out: Record<string, unknown> = { source: 'YouTube Data API v3', untrusted: true };
  if (input.channel) {
    const ref = parseChannelRef(input.channel);
    if (!ref) throw new Error('Give the channel as an @handle, a channel ID (UC...) or a youtube.com/@handle or /channel/ address. Searching by name costs 100 units and is not available');
    const ch = (await api(e, 'channels', { part: 'snippet,statistics,contentDetails', ...('forHandle' in ref ? { forHandle: ref.forHandle } : { id: ref.id }) })).items?.[0];
    if (!ch) throw new Error('No channel found for that reference');
    out.channel = {
      id: ch.id,
      title: ch.snippet?.title,
      handle: ch.snippet?.customUrl,
      url: `https://www.youtube.com/channel/${ch.id}`,
      subscriberCount: ch.statistics?.hiddenSubscriberCount ? undefined : num(ch.statistics?.subscriberCount),
      videoCount: num(ch.statistics?.videoCount),
    };
    const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
    const max = Math.min(Math.max(input.maxVideos ?? 10, 1), 25);
    if (uploads) {
      const list = await api(e, 'playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: String(max) });
      const ids = (list.items ?? []).map((i: any) => i.contentDetails?.videoId).filter(Boolean) as string[];
      if (ids.length) Object.assign(out, await videosById(e, ids));
    }
  }
  if (input.videos?.length) {
    const ids = input.videos.map(parseVideoId);
    if (ids.some((i) => !i)) throw new Error('Each video must be an 11-character ID or a youtube.com or youtu.be address');
    const r = await videosById(e, [...new Set(ids as string[])]);
    out.videos = [...((out.videos as unknown[]) ?? []), ...r.videos];
    if (r.unavailable.length) out.unavailable = r.unavailable;
  }
  return { ...out, retrievedAt: new Date((e.now ?? Date.now)()).toISOString(), quotaUnitsUsedThisRun: unitsUsed(e.runId), quotaLimit: e.limitUnits ?? DEFAULT_LIMIT };
}
