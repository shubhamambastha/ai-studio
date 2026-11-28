import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { InjectPool } from '../db/db.module.js';
import type { CreateMemory, ListMemoriesQuery, UpdateMemory } from './memories.schema.js';

const COLUMNS = `id, workspace_id as "workspaceId", kind, content, source_artifact_id as "sourceArtifactId",
  case when source_artifact_id is null then 'owner' else 'artifact' end as source, confidence,
  created_at as "createdAt", updated_at as "updatedAt", edited_by as "editedBy", expires_at as "expiresAt"`;

const notFound = () => new NotFoundException('Memory not found');

// Every query below filters by workspace_id. A memory from another workspace is not found, even by its id (ME-04).
@Injectable()
export class MemoriesRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async list(q: ListMemoriesQuery) {
    const { rows } = await this.pool.query(
      `select ${COLUMNS} from memories where workspace_id = $1 and ($2::text is null or kind = $2)
       order by created_at desc, id limit $3`,
      [q.workspaceId, q.kind ?? null, q.limit],
    );
    return rows;
  }

  async get(id: string, workspaceId: string) {
    const { rows } = await this.pool.query(`select ${COLUMNS} from memories where id = $1 and workspace_id = $2`, [id, workspaceId]);
    if (!rows[0]) throw notFound();
    return rows[0];
  }

  /** Written by the owner: no source artifact. Memory from approved artifacts is written by the worker's flow. */
  async create(m: CreateMemory) {
    return this.tx(async (db) => {
      const { rows } = await db.query(
        `insert into memories (workspace_id, kind, content) select w.id, $2, $3 from workspaces w where w.id = $1 returning ${COLUMNS}`,
        [m.workspaceId, m.kind, m.content],
      );
      if (!rows[0]) {
        throw new BadRequestException({ code: 'WORKSPACE_NOT_FOUND', message: 'The workspace does not exist.', fields: { workspaceId: 'No such workspace' } });
      }
      await writeAudit(db, { actor: 'owner', action: 'memory.created', target: rows[0].id, outcome: 'created', detail: { workspaceId: m.workspaceId, kind: m.kind } });
      return rows[0];
    });
  }

  async update(id: string, workspaceId: string, p: UpdateMemory) {
    return this.tx(async (db) => {
      // Changed text no longer matches its embedding, so the embedding is cleared for the indexer to redo.
      const { rows } = await db.query(
        `update memories set kind = coalesce($3, kind), content = coalesce($4, content),
           embedding = case when $4::text is null then embedding else null end,
           embedding_model = case when $4::text is null then embedding_model else null end,
           updated_at = now(), edited_by = 'owner'
         where id = $1 and workspace_id = $2 returning ${COLUMNS}`,
        [id, workspaceId, p.kind ?? null, p.content ?? null],
      );
      if (!rows[0]) throw notFound();
      await writeAudit(db, { actor: 'owner', action: 'memory.updated', target: id, outcome: 'updated', detail: { workspaceId, changed: Object.keys(p) } });
      return rows[0];
    });
  }

  /** Deletes the item and leaves a tombstone in the audit log: what and where, a hash of the text, never the text. */
  async remove(id: string, workspaceId: string) {
    return this.tx(async (db) => {
      const { rows } = await db.query(
        'delete from memories where id = $1 and workspace_id = $2 returning kind, content, source_artifact_id as "sourceArtifactId", created_at as "createdAt"',
        [id, workspaceId],
      );
      if (!rows[0]) throw notFound();
      const m = rows[0];
      await writeAudit(db, {
        actor: 'owner', action: 'memory.deleted', target: id, outcome: 'deleted',
        detail: { workspaceId, kind: m.kind, sourceArtifactId: m.sourceArtifactId, createdAt: m.createdAt, contentSha256: createHash('sha256').update(m.content).digest('hex') },
      });
    });
  }

  private async tx<T>(work: (db: PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const result = await work(client);
      await client.query('commit');
      return result;
    } catch (err) {
      await client.query('rollback').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
