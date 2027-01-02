"use client";

import { useApi } from "@/lib/use-api";

// Matches /competitors and /liked-videos (docs/api.md). Titles and numbers are YouTube's, saved in the database and a day old at most unless YouTube can't be read.
export type Competitor = { id: string; channelId: string; title: string; handle: string | null; createdAt: string };
export type ChannelMatch = { id: string; title: string; description: string };
/** The studio's own figures. Missing when scores are switched off, or when there is too little to go on. */
type Boom = { boomScore?: number; viewsPerSubscriber?: number; engagementRate?: number; stillGrowing?: boolean };
export type Video = Boom & { id: string; url: string; title: string; publishedAt: string; durationSeconds?: number; viewCount?: number; channelTitle?: string };
export type ChannelVideos = { savedAt?: string; channel: { title: string; url: string; subscriberCount?: number }; scores: boolean; videos: Video[] };
type Saved = { likedId: string; note: string };
export type LikedVideo = Saved & ((Video & { subscriberCount?: number; unavailable?: undefined }) | { id: string; url: string; unavailable: true });
export type LikedVideos = { savedAt?: string; scores: boolean; videos: LikedVideo[] };

export const MAX_PICKS = 5; // the pipeline's own limit (api/seed/pipelines/youtube-competitor-ideas.json)
export const IDEAS_PIPELINE = "youtube.competitor_ideas";

export const useCompetitors = (workspaceId?: string) => useApi<Competitor[]>(workspaceId ? `/competitors?workspaceId=${workspaceId}` : null);
export const useChannelVideos = (id?: string, workspaceId?: string) =>
  useApi<ChannelVideos>(id && workspaceId ? `/competitors/${id}/videos?workspaceId=${workspaceId}` : null);

export const useLikedVideos = (workspaceId?: string) => useApi<LikedVideos>(workspaceId ? `/liked-videos?workspaceId=${workspaceId}` : null);

/** A link to one video. The API checks that it is a real one. */
export const isVideoLink = (s: string) => /youtu\.be\/|youtube\.com\/(watch\?|(shorts|live|embed)\/)/i.test(s);

/** An @handle, a channel ID or a YouTube address is added directly. Anything else is a name to search for. */
export const isReference = (s: string) => /^@\S+$|^UC[\w-]{22}$|youtube\.com\/|youtu\.be\//i.test(s.trim());

export const BOOMING = 2; // twice the channel's usual views
export const times = (n: number) => (n >= 10 ? Math.round(n).toLocaleString("en") : n.toLocaleString("en", { maximumFractionDigits: n < 0.1 ? 2 : 1 }));

/** What the agents are told about the picked videos: how far each went, and what the owner likes about it. */
export function runNotes(picks: Video[], liked: LikedVideo[] = []) {
  return picks.flatMap((p) => {
    const note = liked.find((l) => l.id === p.id)?.note;
    const facts = [p.boomScore !== undefined && `${times(p.boomScore)} times its channel's usual views (this studio's estimate).`, note && `I like: ${note}`].filter(Boolean);
    return facts.length ? [`"${p.title.slice(0, 60)}": ${facts.join(" ")}`] : [];
  }).join("\n");
}

/** Shorts can be up to 3 minutes, and YouTube's data doesn't mark them, so length is the test. */
export const isShort = (v: Video) => v.durationSeconds !== undefined && v.durationSeconds <= 180;

export const count = (n?: number) => (n === undefined ? "Hidden" : new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n));

export function length(s?: number) {
  if (s === undefined) return "";
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}
