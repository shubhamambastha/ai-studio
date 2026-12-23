import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Pool } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { InjectPool } from '../db/db.module.js';
import { ACTIVE } from '../runs/rules.js';
import type { Decision, ListApprovalsQuery } from './approvals.schema.js';

const COLUMNS = `a.id, a.run_id as "runId", a.step_id as "stepId", s.name as "stepName", r.workspace_id as "workspaceId",
  w.title as "workspaceTitle", p.name as "pipelineName", r.input as "runInput", r.status as "runStatus",
  a.requested_action as "requestedAction", a.decision, a.note, a.choice, a.decided_by as "decidedBy",
  a.created_at as "createdAt", a.decided_at as "decidedAt"`;
const FROM = `from approvals a join runs r on r.id = a.run_id join pipelines p on p.id = r.pipeline_id
  join workspaces w on w.id = r.workspace_id left join steps s on s.id = a.step_id`;

@Injectable()
export class ApprovalsRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /**
   * The inbox. Pending ones come oldest first, so nothing waits behind newer items. A run that stopped at a gate leaves its
   * approval pending, so `pending` also asks that the run can still be resumed: the same rule as `decide`.
   */
  async list(q: ListApprovalsQuery) {
    const { rows } = await this.pool.query(
      `select ${COLUMNS}, left(a.preview::text, 300) as "previewText" ${FROM}
       where ($1::text is null or a.decision = $1) and ($1 is distinct from 'pending' or r.status = any($4)) and ($2::uuid is null or r.workspace_id = $2)
       order by a.created_at ${q.status === 'pending' ? 'asc' : 'desc'}, a.id
       limit $3`,
      [q.status ?? null, q.workspaceId ?? null, q.limit, ACTIVE],
    );
    return rows;
  }

  async get(id: string) {
    const { rows } = await this.pool.query(`select ${COLUMNS}, a.preview ${FROM} where a.id = $1`, [id]);
    return rows[0] ?? null;
  }

  /**
   * Claims a pending approval in one transaction: records the decision, moves a waiting run back to `running`,
   * and writes the audit event. Returns what is needed to undo it if the resume job can't be queued.
   */
  async decide(id: string, d: Decision) {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const { rows } = await client.query(
        `select a.decision, a.run_id as "runId", r.status as "runStatus"
         from approvals a join runs r on r.id = a.run_id where a.id = $1 for update of a`,
        [id],
      );
      const cur = rows[0];
      if (!cur) throw new NotFoundException('Approval not found');
      if (cur.decision !== 'pending') {
        throw new ConflictException({ code: 'APPROVAL_ALREADY_DECIDED', message: `This approval was already ${cur.decision}.` });
      }
      // A finished run has nothing left to resume. `failed` counts: retrying a step is a separate action.
      if (!ACTIVE.includes(cur.runStatus)) {
        throw new UnprocessableEntityException({ code: 'RUN_NOT_ACTIVE', message: `The run is ${cur.runStatus}, so there is nothing to resume.` });
      }
      await client.query(
        `update approvals set decision = $2, note = $3, choice = $4, decided_by = 'owner', decided_at = now() where id = $1`,
        [id, d.decision, d.note ?? null, d.choice ?? null],
      );
      await client.query(`update runs set status = 'running', updated_at = now() where id = $1 and status = 'waiting_approval'`, [cur.runId]);
      await writeAudit(client, { actor: 'owner', action: 'approval.decided', target: id, outcome: d.decision });
      await client.query('commit');
      return { runId: cur.runId as string, previousRunStatus: cur.runStatus as string };
    } catch (err) {
      await client.query('rollback').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  /** Undo `decide` when the resume job could not be queued, so the owner can try again. The audit trail keeps both events. */
  async revert(id: string, runId: string, previousRunStatus: string) {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(`update approvals set decision = 'pending', note = null, choice = null, decided_by = null, decided_at = null where id = $1`, [id]);
      if (previousRunStatus === 'waiting_approval') await client.query(`update runs set status = 'waiting_approval', updated_at = now() where id = $1`, [runId]);
      await writeAudit(client, { actor: 'system', action: 'approval.decision_reverted', target: id, outcome: 'queue_unavailable' });
      await client.query('commit');
    } catch (err) {
      await client.query('rollback').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
