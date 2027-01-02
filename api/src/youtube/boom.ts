// The studio's own figures for how far a video went (docs/superpowers/specs/2027-01-02-youtube-inspiration-design.md).
// Not YouTube's numbers: YouTube allows scores like these only once it has approved the use under an amendment to
// its developer policies, so they are behind YOUTUBE_SCORES and the page labels them as the studio's (docs/integrations.md).

const NEW_MS = 7 * 86_400_000; // a video this young is still collecting its first views
const SHORT_SECONDS = 180; // the page uses the same limit
const MIN_UPLOADS = 4; // a median of fewer says nothing

export interface BoomVideo {
  id: string;
  publishedAt?: string;
  durationSeconds?: number;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
}
export interface Boom {
  boomScore?: number; // views / the channel's usual views
  usualViews?: number;
  viewsPerSubscriber?: number;
  engagementRate?: number; // (likes + comments) / views
  stillGrowing: boolean;
}

function median(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function boomOf(v: BoomVideo, uploads: BoomVideo[], subscribers: number | undefined, now: number): Boom {
  const isNew = (x: BoomVideo) => !x.publishedAt || now - Date.parse(x.publishedAt) < NEW_MS;
  const isShort = (x: BoomVideo) => x.durationSeconds! <= SHORT_SECONDS;
  // A live or scheduled video has no length, and some hide their views: neither is scored or counted.
  const like = v.durationSeconds
    ? uploads.filter((u) => u.id !== v.id && u.durationSeconds && u.viewCount !== undefined && !isNew(u) && isShort(u) === isShort(v)).map((u) => u.viewCount!)
    : [];
  const usualViews = like.length >= MIN_UPLOADS ? median(like) : undefined;
  const { viewCount: views, likeCount: likes, commentCount: comments } = v;
  return {
    usualViews,
    boomScore: usualViews && views !== undefined ? views / usualViews : undefined,
    viewsPerSubscriber: subscribers && views !== undefined ? views / subscribers : undefined,
    engagementRate: views && likes !== undefined && comments !== undefined ? (likes + comments) / views : undefined,
    stillGrowing: isNew(v),
  };
}

/** Highest score first, then the unscored by views. */
export const byBoom = (a: BoomVideo & Partial<Boom>, b: BoomVideo & Partial<Boom>) =>
  (b.boomScore ?? -1) - (a.boomScore ?? -1) || (b.viewCount ?? 0) - (a.viewCount ?? 0);
