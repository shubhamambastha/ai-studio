// The YouTube Data API v3, read-only (docs/integrations.md). Behind the Inspiration page and the agents' `youtube_read` tool.
// Quota: 10,000 units a day. A channel is read through its uploads playlist (channels.list, playlistItems.list, videos.list:
// 3 units). `search.list` has its own allowance of 100 calls a day, so only the owner's name search uses it, never an agent.
// Each run has a unit budget. Answers are kept in youtube_answers (migration 020) and used for a day before YouTube is asked again.

export interface YouTubeEnv {
  apiKey: string;
  runId?: string; // set for an agent's read, which has a budget. The owner's own reads have none
  limitUnits?: number; // per run, default 100
  store?: AnswerStore;
  fresh?: boolean; // ask YouTube whatever is saved, and fail rather than use an old answer
  oldest?: number; // set by each read: when the oldest answer it used came from YouTube
  fetchImpl?: typeof fetch;
  now?: () => number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Google's replies, read field by field with fallbacks
type Json = any;

type Saved = { at: number; value: Json };
export interface AnswerStore {
  get(request: string): Promise<Saved | undefined>;
  set(request: string, value: Json): Promise<void>;
}

const DEFAULT_LIMIT = 100;
const TTL_MS = 24 * 3600 * 1000;
// ponytail: in-memory, so an API restart forgets what a run has spent. Move to Redis if restarts make the quota hard to hold.
const used = new Map<string, number>();

// Handles can use any alphabet, for example @हिन्दी.
const HANDLE = /^@[\p{L}\p{M}\p{N}_.·-]{3,100}$/u;

export type ChannelRef = { forHandle: string } | { id: string };

export function parseChannelRef(s: string): ChannelRef | null {
  const t = s.trim();
  if (HANDLE.test(t)) return { forHandle: t };
  if (/^UC[\w-]{22}$/.test(t)) return { id: t };
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); // "youtube.com/@name" is how people paste it
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
    const handle = decodeURIComponent(u.pathname.split('/')[1] ?? '');
    if (HANDLE.test(handle)) return { forHandle: handle };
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
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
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

export const unitsUsed = (runId?: string) => (runId ? used.get(runId) ?? 0 : 0);

/** The saved answer while it is under a day old, otherwise YouTube's. When YouTube can't be read, an older saved one will do. */
async function api(e: YouTubeEnv, path: string, params: Record<string, string>): Promise<Json> {
  const qs = new URLSearchParams(params).toString();
  const request = `${path}?${qs}`;
  const now = (e.now ?? Date.now)();
  const use = (a: Saved) => { e.oldest = Math.min(e.oldest ?? a.at, a.at); return a.value; };
  const saved = e.fresh ? undefined : await e.store?.get(request);
  if (saved && now - saved.at < TTL_MS) return use(saved);
  try {
    const value = await ask(e, path, qs);
    await e.store?.set(request, value);
    return use({ at: now, value });
  } catch (err) {
    if (saved) return use(saved);
    throw err;
  }
}

async function ask(e: YouTubeEnv, path: string, qs: string): Promise<Json> {
  const spent = unitsUsed(e.runId);
  const limit = e.limitUnits ?? DEFAULT_LIMIT;
  if (e.runId && spent + 1 > limit) throw new Error(`The YouTube quota budget for this run is used up (${spent} of ${limit} units). Report what you could not read as a gap`);
  if (used.size > 500) used.delete(used.keys().next().value!); // runs are short-lived: forget the oldest
  if (e.runId) used.set(e.runId, spent + 1);

  // The key goes in the query string, as Google documents. It is never logged and never echoed in an error.
  const res = await (e.fetchImpl ?? fetch)(`https://www.googleapis.com/youtube/v3/${path}?${qs}&key=${encodeURIComponent(e.apiKey)}`, { signal: AbortSignal.timeout(15_000) });
  const body: Json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`YouTube API ${res.status}: ${String(body?.error?.message ?? 'request failed').slice(0, 200)}`);
  return body;
}

const num = (v: unknown) => (v === undefined || v === null ? undefined : Number(v));

function videoRow(v: Json) {
  return {
    id: v.id as string,
    url: `https://www.youtube.com/watch?v=${v.id}`,
    title: v.snippet?.title,
    channelId: v.snippet?.channelId as string | undefined,
    channelTitle: v.snippet?.channelTitle,
    publishedAt: v.snippet?.publishedAt,
    durationSeconds: v.contentDetails?.duration ? durationSeconds(v.contentDetails.duration) : undefined,
    viewCount: num(v.statistics?.viewCount),
    likeCount: num(v.statistics?.likeCount),
    commentCount: num(v.statistics?.commentCount),
    description: String(v.snippet?.description ?? '').slice(0, 300),
  };
}

// Only what is used below is asked for, so only that is saved.
const VIDEO_FIELDS = 'items(id,snippet(title,channelId,channelTitle,publishedAt,description),contentDetails/duration,statistics)';

/** Up to 50 videos by ID. 1 unit. Deleted and private ones are listed in `unavailable`. */
export async function videosById(e: YouTubeEnv, ids: string[]) {
  const r = await api(e, 'videos', { part: 'snippet,contentDetails,statistics', id: ids.join(','), maxResults: String(ids.length), fields: VIDEO_FIELDS });
  const rows = (r.items ?? []).map(videoRow);
  return { videos: rows, unavailable: ids.filter((id) => !rows.some((v: { id: string }) => v.id === id)) };
}

const CHANNEL = {
  part: 'snippet,statistics,contentDetails',
  fields: 'items(id,snippet(title,customUrl),statistics,contentDetails/relatedPlaylists/uploads)',
};

function channelRow(ch: Json) {
  return {
    id: ch.id as string,
    title: String(ch.snippet?.title ?? ''),
    handle: ch.snippet?.customUrl as string | undefined,
    url: `https://www.youtube.com/channel/${ch.id}`,
    subscriberCount: ch.statistics?.hiddenSubscriberCount ? undefined : num(ch.statistics?.subscriberCount),
    videoCount: num(ch.statistics?.videoCount),
  };
}

/** One channel by handle, link or ID, or null when YouTube has none. 1 unit. */
export async function findChannel(e: YouTubeEnv, ref: ChannelRef) {
  const ch = (await api(e, 'channels', { ...CHANNEL, ...ref })).items?.[0];
  return ch ? channelRow(ch) : null;
}

/** Up to 50 channels by ID. 1 unit. A deleted channel is missing from the answer. */
export async function channelsById(e: YouTubeEnv, ids: string[]) {
  return ((await api(e, 'channels', { ...CHANNEL, id: ids.join(','), maxResults: '50' })).items ?? []).map(channelRow);
}

/** The best five channels for a name. Uses one of the 100 searches a day. */
export async function searchChannels(e: YouTubeEnv, q: string) {
  const r = await api(e, 'search', { part: 'snippet', type: 'channel', q, maxResults: '5', fields: 'items(id/channelId,snippet(title,description))' });
  return (r.items ?? []).flatMap((i: Json) => (i.id?.channelId
    ? [{ id: i.id.channelId as string, title: decodeEntities(String(i.snippet?.title ?? '')), description: decodeEntities(String(i.snippet?.description ?? '')).slice(0, 200) }] : []));
}

// search.list, unlike the other calls, returns titles with HTML entities.
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decodeEntities = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]);

export interface YouTubeInput {
  channel?: string;
  videos?: string[];
  maxVideos?: number;
}

export async function youtubeRead(e: YouTubeEnv, input: YouTubeInput) {
  const out: Record<string, unknown> = { source: 'YouTube Data API v3', untrusted: true };
  if (input.channel) {
    const ref = parseChannelRef(input.channel);
    if (!ref) throw new Error('Give the channel as an @handle, a channel ID (UC...) or a youtube.com/@handle or /channel/ address. A name alone is not enough');
    const ch = (await api(e, 'channels', { ...CHANNEL, ...ref })).items?.[0];
    if (!ch) throw new Error('No channel found for that reference');
    out.channel = channelRow(ch);
    const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
    const max = Math.min(Math.max(input.maxVideos ?? 10, 1), 50);
    if (uploads) {
      const list = await api(e, 'playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: String(max), fields: 'items/contentDetails/videoId' });
      const ids = (list.items ?? []).map((i: Json) => i.contentDetails?.videoId).filter(Boolean) as string[];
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
  return { ...out, retrievedAt: new Date(e.oldest ?? (e.now ?? Date.now)()).toISOString(), quotaUnitsUsedThisRun: unitsUsed(e.runId), quotaLimit: e.limitUnits ?? DEFAULT_LIMIT };
}
