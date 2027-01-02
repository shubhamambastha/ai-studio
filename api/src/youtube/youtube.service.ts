import { BadRequestException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { config } from '../config.js';
import { InjectPool } from '../db/db.module.js';
import { withTransaction } from '../db/tx.js';
import { boomOf, byBoom, type BoomVideo } from './boom.js';
import type { AddCompetitor, AddLikedVideo, EditLikedVideo } from './competitors.schema.js';
import { channelsById, findChannel, parseChannelRef, parseVideoId, searchChannels, videosById, youtubeRead, type AnswerStore, type YouTubeEnv, type YouTubeInput } from './youtube.js';

const COLUMNS = `id, channel_id as "channelId", title, handle, created_at as "createdAt"`;
const MAX_COMPETITORS = 50; // one channels.list call names them all
const LIKED = `id, video_id as "videoId", note, created_at as "createdAt"`;
const MAX_LIKED = 100;
const STALE = `refreshed_at < now() - interval '1 day'`;

const savedAtOf = (e: YouTubeEnv) => e.oldest === undefined ? undefined : new Date(e.oldest).toISOString();

@Injectable()
export class YouTubeService {
  private readonly log = new Logger('YouTube');

  constructor(@InjectPool() private readonly pool: Pool) {}

  private readonly store: AnswerStore = {
    get: async (request) => {
      const { rows } = await this.pool.query('select answer, fetched_at from youtube_answers where request = $1', [request]);
      return rows[0] && { at: rows[0].fetched_at.getTime(), value: rows[0].answer };
    },
    set: async (request, value) => {
      await this.pool.query('insert into youtube_answers (request, answer) values ($1, $2) on conflict (request) do update set answer = excluded.answer, fetched_at = now()', [request, JSON.stringify(value)])
        .catch((e: Error) => this.log.warn(`A YouTube answer was not saved: ${e.message}`)); // it can still be shown
    },
  };

  /** A YouTube failure is a 422 with its reason, so the page and the agent can say what went wrong, and nothing retries it. */
  private async ask<T>(work: (e: YouTubeEnv) => Promise<T>, how: Pick<YouTubeEnv, 'runId' | 'fresh'> = {}): Promise<T> {
    const { apiKey, runUnits } = config.youtube;
    if (!apiKey) throw new UnprocessableEntityException({ code: 'YOUTUBE_NOT_CONFIGURED', message: 'YouTube is not set up. Add YOUTUBE_API_KEY to .env, then restart the API.' });
    try {
      return await work({ apiKey, limitUnits: runUnits, store: this.store, ...how });
    } catch (e) {
      throw new UnprocessableEntityException({ code: 'YOUTUBE_FAILED', message: e instanceof Error ? e.message : 'YouTube could not be read.' });
    }
  }

  readForRun(runId: string, input: YouTubeInput) {
    return this.ask((e) => youtubeRead(e, input), { runId });
  }

  search(q: string) {
    return this.ask((e) => searchChannels(e, q));
  }

  async list(workspaceId: string) {
    await this.refresh(workspaceId);
    const { rows } = await this.pool.query(`select ${COLUMNS} from competitors where workspace_id = $1 order by lower(title), id`, [workspaceId]);
    return rows;
  }

  /** Names are YouTube's data, which may be kept 30 days at most without a refresh. A failure here never hides the list. */
  private async refresh(workspaceId: string) {
    if (!config.youtube.apiKey) return;
    const { rows } = await this.pool.query(`select channel_id from competitors where workspace_id = $1 and ${STALE} order by channel_id`, [workspaceId]);
    if (!rows.length) return;
    try {
      for (const c of await this.ask((e) => channelsById(e, rows.map((r) => r.channel_id)), { fresh: true })) {
        await this.pool.query('update competitors set title = $3, handle = $4, refreshed_at = now() where workspace_id = $1 and channel_id = $2', [workspaceId, c.id, c.title, c.handle ?? null]);
      }
    } catch (e) {
      this.log.warn(`Channel names were not refreshed: ${(e as Error).message}`);
    }
  }

  async add({ workspaceId, channel }: AddCompetitor) {
    const ref = parseChannelRef(channel);
    if (!ref) throw this.invalid('CHANNEL_INVALID', 'Give an @handle, or a link such as youtube.com/@name.');
    const c = await this.ask((e) => findChannel(e, ref));
    if (!c) throw this.invalid('CHANNEL_NOT_FOUND', 'YouTube has no channel at that address.');
    return withTransaction(this.pool, async (db) => {
      await this.lockWorkspace(db, workspaceId);
      const have = await db.query(`select ${COLUMNS} from competitors where workspace_id = $1`, [workspaceId]);
      const same = have.rows.find((r) => r.channelId === c.id);
      if (same) return same; // adding a channel twice is not an error
      if (have.rows.length >= MAX_COMPETITORS) throw this.invalid('COMPETITOR_LIMIT', `You can save ${MAX_COMPETITORS} channels. Remove one first.`);
      const { rows } = await db.query(
        `insert into competitors (workspace_id, channel_id, title, handle) values ($1, $2, $3, $4) returning ${COLUMNS}`,
        [workspaceId, c.id, c.title, c.handle ?? null],
      );
      await writeAudit(db, { actor: 'owner', action: 'competitor.added', target: rows[0].id, outcome: 'created', detail: { workspaceId, channelId: c.id } });
      return rows[0];
    });
  }

  async remove(id: string, workspaceId: string) {
    await withTransaction(this.pool, async (db) => {
      const { rows } = await db.query('delete from competitors where id = $1 and workspace_id = $2 returning channel_id as "channelId"', [id, workspaceId]);
      if (!rows[0]) throw new NotFoundException('Channel not found');
      await writeAudit(db, { actor: 'owner', action: 'competitor.removed', target: id, outcome: 'deleted', detail: { workspaceId, channelId: rows[0].channelId } });
    });
  }

  /** The latest 50 uploads, biggest boom first. With scores off, YouTube's own numbers only, most viewed first. */
  async videos(id: string, workspaceId: string) {
    const { rows } = await this.pool.query('select channel_id from competitors where id = $1 and workspace_id = $2', [id, workspaceId]);
    if (!rows[0]) throw new NotFoundException('Channel not found');
    const { channel, uploads, savedAt } = await this.ask(async (e) => ({ ...(await this.uploads(e, rows[0].channel_id)), savedAt: savedAtOf(e) }));
    const { scores } = config.youtube;
    const videos = uploads.map((v) => (scores ? { ...v, ...boomOf(v, uploads, channel?.subscriberCount, Date.now()) } : v)).sort(byBoom);
    return { channel, scores, savedAt, videos };
  }

  /** For the page's Refresh button: asks YouTube about everything in both lists. What can't be read keeps its saved answer and is named. */
  async refreshAll(workspaceId: string) {
    const { rows } = await this.pool.query('select channel_id, title from competitors where workspace_id = $1 order by lower(title)', [workspaceId]);
    await this.ask(async (e) => {
      const results = await Promise.allSettled([...rows.map((r) => this.uploads({ ...e }, r.channel_id)), this.liked(workspaceId, true)]);
      const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [{ what: rows[i]?.title ?? 'the videos you like', why: (r.reason as Error).message }] : []));
      if (failed.length) throw new Error(`Could not refresh ${failed.map((f) => f.what).join(', ')}. ${failed[0].why}`);
    }, { fresh: true });
  }

  /** A channel and its latest 50 uploads. 3 units when YouTube is asked. */
  private async uploads(e: YouTubeEnv, channelId: string) {
    const r = await youtubeRead(e, { channel: channelId, maxVideos: 50 }) as { channel?: { subscriberCount?: number }; videos?: BoomVideo[] };
    return { channel: r.channel, uploads: r.videos ?? [] };
  }

  /** The videos the owner likes, biggest boom first. One that YouTube no longer shows stays in the list, marked `unavailable`. */
  async liked(workspaceId: string, fresh = false) {
    const { scores } = config.youtube;
    const { rows } = await this.pool.query(`select ${LIKED} from liked_videos where workspace_id = $1 order by created_at desc, id`, [workspaceId]);
    if (!rows.length) return { scores, videos: [] };
    return this.ask(async (e) => {
      const ids = rows.map((r) => r.videoId as string);
      const facts = new Map<string, BoomVideo & { channelId?: string }>();
      for (let i = 0; i < ids.length; i += 50) for (const v of (await videosById(e, ids.slice(i, i + 50))).videos) facts.set(v.id, v);
      const channels = [...new Set([...facts.values()].map((v) => v.channelId).filter((c) => c !== undefined))];
      const subscribers = new Map<string, number | undefined>();
      for (let i = 0; i < channels.length; i += 50) for (const c of await channelsById(e, channels.slice(i, i + 50))) subscribers.set(c.id, c.subscriberCount);
      // A channel that can't be read costs its videos their score, never the whole list.
      const uploads = new Map(await Promise.all((scores ? channels : []).map(async (c) => [c, (await this.uploads({ ...e, fresh: false }, c).catch((err: Error) => void this.log.warn(`No scores for ${c}: ${err.message}`)))?.uploads ?? []] as const)));
      const videos = rows.map(({ id, videoId, note, createdAt }) => {
        const v = facts.get(videoId);
        const saved = { likedId: id as string, note: note as string, likedAt: createdAt };
        if (!v) return { ...saved, id: videoId as string, url: `https://www.youtube.com/watch?v=${videoId}`, unavailable: true };
        const subscriberCount = subscribers.get(v.channelId ?? '');
        return { ...v, ...(scores && boomOf(v, uploads.get(v.channelId ?? '') ?? [], subscriberCount, Date.now())), subscriberCount, ...saved };
      });
      return { scores, savedAt: savedAtOf(e), videos: videos.sort(byBoom) };
    }, { fresh });
  }

  async like({ workspaceId, video }: AddLikedVideo) {
    const videoId = parseVideoId(video);
    if (!videoId) throw this.invalid('VIDEO_INVALID', 'Give a YouTube video link, such as youtube.com/watch?v=...', 'video');
    const found = await this.ask((e) => videosById(e, [videoId]));
    if (!found.videos.length) throw this.invalid('VIDEO_NOT_FOUND', 'YouTube has no public video at that address.', 'video');
    return withTransaction(this.pool, async (db) => {
      await this.lockWorkspace(db, workspaceId);
      const { rows: have } = await db.query(`select ${LIKED} from liked_videos where workspace_id = $1`, [workspaceId]);
      const same = have.find((r) => r.videoId === videoId);
      if (same) return same; // liking a video twice is not an error
      if (have.length >= MAX_LIKED) throw this.invalid('LIKED_LIMIT', `You can save ${MAX_LIKED} videos. Remove one first.`, 'video');
      const { rows } = await db.query(`insert into liked_videos (workspace_id, video_id) values ($1, $2) returning ${LIKED}`, [workspaceId, videoId]);
      await writeAudit(db, { actor: 'owner', action: 'liked_video.added', target: rows[0].id, outcome: 'created', detail: { workspaceId, videoId } });
      return rows[0];
    });
  }

  async editLiked(id: string, { workspaceId, note }: EditLikedVideo) {
    const { rows } = await this.pool.query(`update liked_videos set note = $3 where id = $1 and workspace_id = $2 returning ${LIKED}`, [id, workspaceId, note]);
    if (!rows[0]) throw new NotFoundException('Video not found');
    return rows[0];
  }

  async unlike(id: string, workspaceId: string) {
    await withTransaction(this.pool, async (db) => {
      const { rows } = await db.query('delete from liked_videos where id = $1 and workspace_id = $2 returning video_id as "videoId"', [id, workspaceId]);
      if (!rows[0]) throw new NotFoundException('Video not found');
      await writeAudit(db, { actor: 'owner', action: 'liked_video.removed', target: id, outcome: 'deleted', detail: { workspaceId, videoId: rows[0].videoId } });
    });
  }

  /** The lock makes two adds take turns, so the limits hold. */
  private async lockWorkspace(db: PoolClient, workspaceId: string) {
    const ws = await db.query(`select id from workspaces where id = $1 and kind = 'youtube' for update`, [workspaceId]);
    if (!ws.rowCount) throw new BadRequestException({ code: 'WORKSPACE_NOT_FOUND', message: 'The YouTube workspace does not exist.', fields: { workspaceId: 'No such workspace' } });
  }

  private invalid(code: string, message: string, field = 'channel') {
    return new BadRequestException({ code, message, fields: { [field]: message } });
  }
}
