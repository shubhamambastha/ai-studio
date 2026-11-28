import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../db/db.module.js';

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

  async list(): Promise<WorkspaceSummary[]> {
    const { rows } = await this.pool.query(`
      select w.id, w.kind, w.title,
        (select count(*)::int from runs r
           where r.workspace_id = w.id and r.status = 'running') as "runningRuns",
        (select count(*)::int from approvals a join runs r on r.id = a.run_id
           where r.workspace_id = w.id and a.decision = 'pending') as "pendingApprovals"
      from workspaces w
      order by w.created_at, w.title`);
    return rows;
  }
}
