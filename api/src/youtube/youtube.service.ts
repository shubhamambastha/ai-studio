import { BadRequestException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Pool } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { config } from '../config.js';
import { InjectPool } from '../db/db.module.js';
import { withTransaction } from '../db/tx.js';
import type { AddCompetitor } from './competitors.schema.js';
import { channelsById, findChannel, parseChannelRef, searchChannels, youtubeRead, type YouTubeEnv, type YouTubeInput } from './youtube.js';

const COLUMNS = `id, channel_id as "channelId", title, handle, created_at as "createdAt"`;
const MAX_COMPETITORS = 50; // one channels.list call names them all
const STALE = `refreshed_at < now() - interval '1 day'`;

@Injectable()
export class YouTubeService {
  private readonly log = new Logger('YouTube');

  constructor(@InjectPool() private readonly pool: Pool) {}

  /** A YouTube failure is a 422 with its reason, so the page and the agent can say what went wrong, and nothing retries it. */
  private async ask<T>(work: (e: YouTubeEnv) => Promise<T>, runId?: string): Promise<T> {
    const { apiKey, runUnits } = config.youtube;
    if (!apiKey) throw new UnprocessableEntityException({ code: 'YOUTUBE_NOT_CONFIGURED', message: 'YouTube is not set up. Add YOUTUBE_API_KEY to .env, then restart the API.' });
    try {
      return await work({ apiKey, runId, limitUnits: runUnits });
    } catch (e) {
      throw new UnprocessableEntityException({ code: 'YOUTUBE_FAILED', message: e instanceof Error ? e.message : 'YouTube could not be read.' });
    }
  }

  readForRun(runId: string, input: YouTubeInput) {
    return this.ask((e) => youtubeRead(e, input), runId);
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
      for (const c of await this.ask((e) => channelsById(e, rows.map((r) => r.channel_id)))) {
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
      // The lock makes two adds take turns, so the limit holds.
      const ws = await db.query(`select id from workspaces where id = $1 and kind = 'youtube' for update`, [workspaceId]);
      if (!ws.rowCount) throw new BadRequestException({ code: 'WORKSPACE_NOT_FOUND', message: 'The YouTube workspace does not exist.', fields: { workspaceId: 'No such workspace' } });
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

  /** The latest 50 uploads with YouTube's own numbers, most viewed first. No score of our own: YouTube's terms don't allow one. */
  async videos(id: string, workspaceId: string) {
    const { rows } = await this.pool.query('select channel_id from competitors where id = $1 and workspace_id = $2', [id, workspaceId]);
    if (!rows[0]) throw new NotFoundException('Channel not found');
    const r = await this.ask((e) => youtubeRead(e, { channel: rows[0].channel_id, maxVideos: 50 })) as { channel?: unknown; videos?: { viewCount?: number }[] };
    const videos = [...(r.videos ?? [])].sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0));
    return { channel: r.channel, videos };
  }

  private invalid(code: string, message: string) {
    return new BadRequestException({ code, message, fields: { channel: message } });
  }
}
