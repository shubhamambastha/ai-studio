import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../db/db.module.js';

// A pipeline row is metadata for the UI. The executable graph lives in the worker (docs/data-model.md).
const COLUMNS = `id, workspace_id as "workspaceId", name, definition->>'title' as title, version,
  definition->>'description' as description, definition->'inputSchema' as "inputSchema"`;

@Injectable()
export class PipelinesRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async list(workspaceId?: string) {
    const { rows } = await this.pool.query(
      `select ${COLUMNS} from pipelines where ($1::uuid is null or workspace_id = $1) order by name, version desc`,
      [workspaceId ?? null],
    );
    return rows;
  }

  async get(id: string) {
    const { rows } = await this.pool.query(`select ${COLUMNS} from pipelines where id = $1`, [id]);
    return rows[0] ?? null;
  }
}
