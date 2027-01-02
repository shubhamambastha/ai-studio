// The owner's own channel over its last 28 days, from the YouTube Analytics API and the Data API, with their Google sign-in
// (docs/integrations.md). Analytics runs a few days behind, so the 28 days end on the last day YouTube has figures for.

import { durationSeconds } from './youtube.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Google's replies, read field by field with fallbacks
type Json = any;
/** `change` is a percentage against the 28 days before, or null when there is nothing to compare with. */
export interface Figure { value: number; change: number | null }
export interface ChannelAnalytics {
  channel: string;
  days: { day: string; views: number }[];
  subscribers: Figure | null; // YouTube rounds it to three figures, for the owner too
  views: Figure;
  watchHours: Figure;
  revenue: Figure | null; // rupees. null when the channel earns nothing through YouTube or the permission was not given
  topVideos: { id: string; title: string; durationSeconds?: number; views: number }[];
  /** The newest public videos with their live view count, which runs days ahead of everything above. */
  latest: { id: string; title: string; durationSeconds?: number; publishedAt: string; views: number }[];
}

const WINDOW = 28;
const LAG = 3; // where the window ends when YouTube has no rows at all

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

class GoogleError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function get(fetchImpl: typeof fetch, token: string, url: string, params: Record<string, string>): Promise<Json> {
  const res = await fetchImpl(`${url}?${new URLSearchParams(params)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  const body: Json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleError(res.status, `YouTube answered ${res.status}: ${String(body?.error?.message ?? 'request failed').slice(0, 300)}`);
  return body;
}

const percent = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null);

/** Sums one column over the 28 days ending on `end`, and compares it with the 28 days before. YouTube leaves out days without figures. */
function figure(rows: Json[][], column: number, end: string): Figure {
  const sum = (from: string, to: string) => rows.reduce((a, r) => (r[0] >= from && r[0] <= to ? a + Number(r[column]) : a), 0);
  const value = sum(addDays(end, 1 - WINDOW), end);
  return { value, change: percent(value, sum(addDays(end, 1 - 2 * WINDOW), addDays(end, -WINDOW))) };
}

export async function channelAnalytics(token: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<ChannelAnalytics> {
  const today = new Date(now).toISOString().slice(0, 10);
  const report = async (p: Record<string, string>): Promise<Json[][]> =>
    (await get(fetchImpl, token, 'https://youtubeanalytics.googleapis.com/v2/reports', { ids: 'channel==MINE', startDate: addDays(today, -70), endDate: today, ...p })).rows ?? [];
  const data = (path: string, p: Record<string, string>) => get(fetchImpl, token, `https://www.googleapis.com/youtube/v3/${path}`, p);

  const [mine, daily, money] = await Promise.all([
    data('channels', { part: 'snippet,statistics,contentDetails', mine: 'true' }),
    report({ dimensions: 'day', sort: 'day', metrics: 'views,subscribersGained,subscribersLost' }),
    // Asked for on its own: YouTube refuses it for a channel that isn't monetised, and it can run further behind.
    report({ dimensions: 'day', sort: 'day', metrics: 'estimatedRevenue', currency: 'INR' }).catch((e) => {
      if (e instanceof GoogleError && [400, 401, 403].includes(e.status)) return [];
      throw e;
    }),
  ]);
  const channel = mine.items?.[0];
  if (!channel) throw new Error('This Google account has no YouTube channel. Reauthorize and pick the account or brand channel that owns it');

  const end: string = daily.at(-1)?.[0] ?? addDays(today, -LAG);
  const start = addDays(end, 1 - WINDOW);
  // Asked for as a total. YouTube rounds each day down to whole minutes, so adding the days up loses most of a small channel's watch time.
  const minutes = async (startDate: string, endDate: string) => Number((await report({ startDate, endDate, metrics: 'estimatedMinutesWatched' }))[0]?.[0] ?? 0);
  const [top, watched, watchedBefore] = await Promise.all([
    report({ startDate: start, endDate: end, dimensions: 'video', metrics: 'views', sort: '-views', maxResults: '5' }),
    minutes(start, end),
    minutes(addDays(start, -WINDOW), addDays(start, -1)),
  ]);
  const facts: Json[] = top.length ? (await data('videos', { part: 'snippet,contentDetails', id: top.map((r) => r[0]).join(',') })).items ?? [] : [];

  const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
  // A channel that never uploaded has no such playlist, and YouTube answers 404. 15 leaves room for private and scheduled ones.
  const newest: Json[] = uploads ? (await data('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '15' }).catch((e) => {
    if (e instanceof GoogleError && e.status === 404) return {};
    throw e;
  })).items ?? [] : [];
  const uploaded: Json[] = newest.length ? (await data('videos', { part: 'snippet,contentDetails,statistics,status', id: newest.map((i) => i.contentDetails.videoId).join(',') })).items ?? [] : [];

  const viewsOn = new Map(daily.map((r) => [r[0], Number(r[1])]));
  const s = channel.statistics ?? {};
  const subscribers = s.subscriberCount === undefined ? null : Number(s.subscriberCount);
  const gained = figure(daily, 2, end).value - figure(daily, 3, end).value;
  return {
    channel: String(channel.snippet?.title ?? 'Your channel'),
    days: Array.from({ length: WINDOW }, (_, i) => addDays(start, i)).map((day) => ({ day, views: viewsOn.get(day) ?? 0 })),
    subscribers: subscribers === null ? null : { value: subscribers, change: percent(subscribers, subscribers - gained) },
    views: figure(daily, 1, end),
    watchHours: { value: watched / 60, change: percent(watched, watchedBefore) },
    revenue: money.length ? figure(money, 1, money.at(-1)![0]) : null,
    topVideos: top.map(([id, views]) => {
      const v = facts.find((f) => f.id === id);
      return { id, title: String(v?.snippet?.title ?? 'Deleted video'), durationSeconds: durationSeconds(v?.contentDetails?.duration ?? ''), views: Number(views) };
    }),
    latest: uploaded.filter((v) => v.status?.privacyStatus === 'public')
      .sort((a, b) => Date.parse(b.snippet.publishedAt) - Date.parse(a.snippet.publishedAt)).slice(0, 5)
      .map((v) => ({ id: v.id, title: String(v.snippet.title), durationSeconds: durationSeconds(v.contentDetails?.duration ?? ''), publishedAt: v.snippet.publishedAt, views: Number(v.statistics?.viewCount ?? 0) })),
  };
}
