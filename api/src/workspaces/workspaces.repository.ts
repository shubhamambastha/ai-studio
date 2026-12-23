import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../db/db.module.js';
import { ACTIVE } from '../runs/rules.js';

export interface WorkspaceSummary {
  id: string;
  kind: 'youtube' | 'instagram' | 'product';
  title: string;
  runningRuns: number;
  pendingApprovals: number;
}

@Injectable()
export class WorkspacesRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async list(id?: string): Promise<WorkspaceSummary[]> {
    const { rows } = await this.pool.query(
      `select w.id, w.kind, w.title,
        (select count(*)::int from runs r
           where r.workspace_id = w.id and r.status = 'running') as "runningRuns",
        (select count(*)::int from approvals a join runs r on r.id = a.run_id
           where r.workspace_id = w.id and a.decision = 'pending' and r.status = any($2)) as "pendingApprovals"
      from workspaces w
      where ($1::uuid is null or w.id = $1)
      order by w.created_at, w.title`,
      [id ?? null, ACTIVE], // an approval of a finished run can't be decided, so it isn't waiting
    );
    return rows;
  }

  async get(id: string) {
    return (await this.list(id))[0] ?? null;
  }
}
