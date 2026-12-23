import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../db/db.module.js';
import { validationFailed } from '../errors/errors.js';
import { decodeCursor, encodeCursor } from '../util/cursor.js';
import type { ListAssetsQuery } from './assets.schema.js';

@Injectable()
export class AssetsRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /** Newest first. `size_bytes` is a bigint, which pg returns as a string, so it is cast: a double is exact to 9 PB. */
  async list(q: ListAssetsQuery) {
    const after = q.cursor ? decodeCursor(q.cursor) : null;
    if (q.cursor && !after) throw validationFailed([{ message: 'Not a cursor from this API', path: ['cursor'] }]);
    const { rows } = await this.pool.query(
      `select id, storage_uri as "storageUri", mime_type as "mimeType", size_bytes::float8 as "sizeBytes", source,
              rights_note as "rightsNote", retention_state as "retentionState", created_at as "createdAt", created_at::text as "_ts"
       from assets
       where ($1::text is null or source = $1)
         and ($2::timestamptz is null or (created_at, id) < ($2::timestamptz, $3::uuid))
       order by created_at desc, id desc limit $4`,
      [q.source ?? null, after?.ts ?? null, after?.id ?? null, q.limit + 1],
    );
    const items = rows.slice(0, q.limit);
    const last = items.at(-1);
    const nextCursor = rows.length > q.limit && last ? encodeCursor({ ts: last._ts, id: last.id }) : null;
    return { items: items.map((a) => (delete a._ts, a)), nextCursor };
  }
}
