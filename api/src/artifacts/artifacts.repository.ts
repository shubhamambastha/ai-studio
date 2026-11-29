import { Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../db/db.module.js';
import { validationFailed } from '../errors/errors.js';
import { decodeCursor, encodeCursor } from '../util/cursor.js';
import type { ListArtifactsQuery } from './artifacts.schema.js';

// An artifact has no title column. Its own `title` (a script has one) wins, then what the run was about, then its kind.
const SUMMARY = `a.id, a.workspace_id as "workspaceId", w.title as "workspaceTitle", a.run_id as "runId", p.name as "pipelineName",
  a.step_id as "stepId", a.kind, coalesce(a.content->>'title', r.input->>'topic', r.input->>'idea', a.kind) as title,
  a.approved, a.approved_at as "approvedAt", a.created_at as "createdAt"`;
const FROM = `from artifacts a left join workspaces w on w.id = a.workspace_id left join runs r on r.id = a.run_id
  left join pipelines p on p.id = r.pipeline_id`;

@Injectable()
export class ArtifactsRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /** Newest first, without the content: a list of long scripts would be heavy. */
  async list(q: ListArtifactsQuery) {
    const after = q.cursor ? decodeCursor(q.cursor) : null;
    if (q.cursor && !after) throw validationFailed([{ message: 'Not a cursor from this API', path: ['cursor'] }]);
    const { rows } = await this.pool.query(
      `select ${SUMMARY}, a.created_at::text as "_ts" ${FROM}
       where ($1::uuid is null or a.workspace_id = $1) and ($2::text is null or a.kind = $2) and ($3::uuid is null or a.run_id = $3)
         and ($4::boolean is null or a.approved = $4)
         and ($5::timestamptz is null or a.created_at >= $5) and ($6::timestamptz is null or a.created_at < $6)
         and ($7::timestamptz is null or (a.created_at, a.id) < ($7::timestamptz, $8::uuid))
       order by a.created_at desc, a.id desc limit $9`,
      [q.workspaceId ?? null, q.kind ?? null, q.runId ?? null, q.approved ?? null, q.from ?? null, q.to ?? null,
       after?.ts ?? null, after?.id ?? null, q.limit + 1],
    );
    const items = rows.slice(0, q.limit);
    const last = items.at(-1);
    const nextCursor = rows.length > q.limit && last ? encodeCursor({ ts: last._ts, id: last.id }) : null;
    return { items: items.map((a) => (delete a._ts, a)), nextCursor };
  }

  /** Content, metadata and the artifact's sources (the `sources` list inside its content, if it has one). */
  async get(id: string) {
    const { rows } = await this.pool.query(
      `select ${SUMMARY}, a.uri, a.checksum, a.metadata, a.content,
              case when jsonb_typeof(a.content->'sources') = 'array' then a.content->'sources' else '[]'::jsonb end as sources
       ${FROM} where a.id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Artifact not found');
    return rows[0];
  }
}
