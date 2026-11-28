import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../db/db.module.js';
import { validationFailed } from '../errors/errors.js';
import type { ListAuditQuery } from './audit.schema.js';

// Read-only. Nothing in the API changes or deletes an audit event, and the application's database role can't either.
@Injectable()
export class AuditRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /** Newest first. The cursor is the id of the last item returned, wrapped so clients treat it as opaque. */
  async list(q: ListAuditQuery) {
    let before: string | null = null;
    if (q.cursor) {
      before = Buffer.from(q.cursor, 'base64url').toString();
      if (!/^\d{1,18}$/.test(before)) throw validationFailed([{ message: 'Not a cursor from this API', path: ['cursor'] }]);
    }
    const { rows } = await this.pool.query(
      `select id::text, created_at as "createdAt", actor, action, target, outcome, detail, correlation_id as "correlationId"
       from audit_events
       where ($1::text is null or action = $1 or starts_with(action, $1 || '.'))
         and ($2::timestamptz is null or created_at >= $2) and ($3::timestamptz is null or created_at < $3)
         and ($4::bigint is null or id < $4)
       order by audit_events.id desc limit $5`, // qualified: a bare `id` would sort by the text alias above
      [q.action ?? null, q.from ?? null, q.to ?? null, before, q.limit + 1],
    );
    const items = rows.slice(0, q.limit);
    const nextCursor = rows.length > q.limit ? Buffer.from(items[items.length - 1].id).toString('base64url') : null;
    return { items, nextCursor };
  }
}
