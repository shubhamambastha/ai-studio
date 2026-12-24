import { Injectable } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { InjectPool } from '../db/db.module.js';
import { withTransaction } from '../db/tx.js';

// A built-in pipeline's row is metadata: its graph lives in the worker. One built in the app also holds `inputs` and `steps`
// (what the owner edits) and `items` (what the worker runs), so `steps` is null for a built-in one (docs/data-model.md).
const COLUMNS = `id, workspace_id as "workspaceId", name, definition->>'title' as title, version,
  definition->>'description' as description, definition->'inputSchema' as "inputSchema",
  definition->'inputs' as inputs, definition->'steps' as steps`;

@Injectable()
export class PipelinesRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /** The latest version of each pipeline. */
  async list(workspaceId?: string) {
    const { rows } = await this.pool.query(
      `select * from (
         select distinct on (workspace_id, name) ${COLUMNS} from pipelines
         where ($1::uuid is null or workspace_id = $1) order by workspace_id, name, version desc
       ) latest order by name`,
      [workspaceId ?? null],
    );
    return rows;
  }

  async get(id: string) {
    const { rows } = await this.pool.query(`select ${COLUMNS} from pipelines where id = $1`, [id]);
    return rows[0] ?? null;
  }

  /** Null when the workspace already has a pipeline with this name. */
  create(workspaceId: string, name: string, definition: object) {
    return this.insert(workspaceId, name, 1, definition, 'pipeline.created');
  }

  /** Null when `from` is no longer the latest version. */
  addVersion(from: { workspaceId: string; name: string; version: number }, definition: object) {
    return this.insert(from.workspaceId, from.name, from.version + 1, definition, 'pipeline.updated');
  }

  private insert(workspaceId: string, name: string, version: number, definition: object, action: string) {
    return withTransaction(this.pool, async (db: PoolClient) => {
      await db.query('select 1 from workspaces where id = $1 for update', [workspaceId]); // one save at a time, so a version is never made twice
      const { rows } = await db.query(
        `insert into pipelines (workspace_id, name, version, definition)
         select $1::uuid, $2::text, $3::int, $4::jsonb
         where not exists (select 1 from pipelines where workspace_id = $1::uuid and name = $2::text and version >= $3::int)
         returning ${COLUMNS}`,
        [workspaceId, name, version, JSON.stringify(definition)],
      );
      if (!rows[0]) return null;
      await writeAudit(db, { actor: 'owner', action, target: rows[0].id, outcome: 'saved', detail: { workspaceId, name, version } });
      return rows[0];
    });
  }
}
