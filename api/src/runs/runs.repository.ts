import { Injectable } from '@nestjs/common';
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { InjectPool } from '../db/db.module.js';
import { withTransaction } from '../db/tx.js';
import { canCancel, whyNotRetryable } from './rules.js';
import type { ListRunsQuery } from './runs.schema.js';

const RUN = `r.id, r.workspace_id as "workspaceId", r.pipeline_id as "pipelineId", p.name as "pipelineName",
  p.definition->>'title' as "pipelineTitle", p.version as "pipelineVersion", r.status, r.input,
  r.budget_usd as "budgetUsd", r.spent_usd as "spentUsd", r.cancel_requested as "cancelRequested", r.error,
  r.created_at as "createdAt", r.updated_at as "updatedAt"`;

@Injectable()
export class RunsRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /** The run's id is also its LangGraph thread id. */
  async insert(r: { id: string; pipelineId: string; workspaceId: string; input: unknown; budgetUsd: string; agentSnapshot: unknown }) {
    await this.pool.query(
      `insert into runs (id, pipeline_id, workspace_id, status, input, thread_id, budget_usd, agent_snapshot)
       values ($1, $2, $3, 'queued', $4::jsonb, $6, $5, $7::jsonb)`,
      [r.id, r.pipelineId, r.workspaceId, JSON.stringify(r.input), r.budgetUsd, r.id, JSON.stringify(r.agentSnapshot)],
    );
  }

  /** What starting a run needs to know about an artifact its input names. */
  async artifact(id: string): Promise<{ kind: string; approved: boolean; title: string | null } | undefined> {
    return (await this.pool.query(`select kind, approved, content->>'title' as title from artifacts where id = $1`, [id])).rows[0];
  }

  async markFailed(id: string, error: string) {
    await this.pool.query(`update runs set status = 'failed', error = $2, updated_at = now() where id = $1`, [id, error]);
  }

  /** Newest first. The cursor is the last row's (created_at, id), kept as text so no precision is lost. */
  async list(q: Omit<ListRunsQuery, 'cursor'> & { after?: { ts: string; id: string } }) {
    const { rows } = await this.pool.query(
      `select ${RUN}, r.created_at::text as "_ts"
       from runs r join pipelines p on p.id = r.pipeline_id
       where ($1::uuid is null or r.workspace_id = $1) and ($2::text is null or r.status = $2)
         and ($3::timestamptz is null or (r.created_at, r.id) < ($3::timestamptz, $4::uuid))
       order by r.created_at desc, r.id desc
       limit $5`,
      [q.workspaceId ?? null, q.status ?? null, q.after?.ts ?? null, q.after?.id ?? null, q.limit + 1],
    );
    const more = rows.length > q.limit;
    const items = rows.slice(0, q.limit);
    const last = items.at(-1);
    const nextCursor = more && last ? Buffer.from(JSON.stringify([last._ts, last.id])).toString('base64url') : null;
    return { items: items.map((run) => (delete run._ts, run)), nextCursor };
  }

  async exists(id: string) {
    return ((await this.pool.query('select 1 from runs where id = $1', [id])).rowCount ?? 0) > 0;
  }

  async get(id: string) {
    const [run, steps, approvals, totals] = await Promise.all([
      this.pool.query(`select ${RUN} from runs r join pipelines p on p.id = r.pipeline_id where r.id = $1`, [id]),
      this.pool.query(
        `select id, position, name, agent_id as "agentId", status, attempts, provider, model,
                input_tokens as "inputTokens", output_tokens as "outputTokens", cost_usd as "costUsd", error,
                started_at as "startedAt", finished_at as "finishedAt"
         from steps where run_id = $1 order by position`, [id]),
      this.pool.query(
        `select id, step_id as "stepId", requested_action as "requestedAction", decision,
                created_at as "createdAt", decided_at as "decidedAt"
         from approvals where run_id = $1 order by created_at`, [id]),
      this.pool.query(
        `select (select count(*)::int from model_calls where run_id = $1) as "modelCalls",
                (select count(*)::int from tool_calls where run_id = $1) as "toolCalls",
                (select coalesce(sum(input_tokens), 0)::int from model_calls where run_id = $1) as "inputTokens",
                (select coalesce(sum(output_tokens), 0)::int from model_calls where run_id = $1) as "outputTokens"`, [id]),
    ]);
    if (!run.rows[0]) return null;
    return { ...run.rows[0], steps: steps.rows, approvals: approvals.rows, totals: totals.rows[0] };
  }

  private tx<T>(work: (db: PoolClient) => Promise<T>) {
    return withTransaction(this.pool, work);
  }

  /** Sets the cancel flag the worker reads between steps. `newly` is false when it was already set. */
  cancel(runId: string) {
    return this.tx(async (db) => {
      const { rows } = await db.query('select status, cancel_requested as "requested" from runs where id = $1 for update', [runId]);
      const run = rows[0];
      if (!run) throw new NotFoundException('Run not found');
      if (!canCancel(run.status)) throw new ConflictException({ code: 'RUN_FINISHED', message: `The run is already ${run.status}.` });
      if (run.requested) return { newly: false };
      await db.query('update runs set cancel_requested = true, updated_at = now() where id = $1', [runId]);
      await writeAudit(db, { actor: 'owner', action: 'run.cancel_requested', target: runId, outcome: 'requested' });
      return { newly: true };
    });
  }

  /** Undoes `cancel` when the cancel job could not be queued. */
  uncancel(runId: string) {
    return this.tx(async (db) => {
      await db.query('update runs set cancel_requested = false, updated_at = now() where id = $1', [runId]);
      await writeAudit(db, { actor: 'system', action: 'run.cancel_reverted', target: runId, outcome: 'queue_unavailable' });
    });
  }

  /** Marks the failed step queued and the run running again. Returns what `unretry` needs to put it back. */
  retryStep(runId: string, stepId: string) {
    return this.tx(async (db) => {
      const run = (await db.query('select status, error from runs where id = $1 for update', [runId])).rows[0];
      if (!run) throw new NotFoundException('Run not found');
      const step = (await db.query(
        'select status, position, (select max(position) from steps where run_id = $1)::int as "last" from steps where id = $2 and run_id = $1 for update',
        [runId, stepId],
      )).rows[0];
      if (!step) throw new NotFoundException('Step not found');
      const why = whyNotRetryable(run, step, step.last);
      if (why) throw new UnprocessableEntityException({ code: 'STEP_NOT_RETRYABLE', message: why });
      await db.query(`update steps set status = 'queued' where id = $1`, [stepId]);
      await db.query(`update runs set status = 'running', error = null, updated_at = now() where id = $1`, [runId]);
      await writeAudit(db, { actor: 'owner', action: 'run.step_retry_requested', target: stepId, outcome: 'requested' });
      return { error: run.error as string | null };
    });
  }

  /** Undoes `retryStep` when the job could not be queued: the run is failed again, with its error. */
  unretry(runId: string, stepId: string, error: string | null) {
    return this.tx(async (db) => {
      await db.query(`update steps set status = 'failed' where id = $1`, [stepId]);
      await db.query(`update runs set status = 'failed', error = $2, updated_at = now() where id = $1`, [runId, error]);
      await writeAudit(db, { actor: 'system', action: 'run.step_retry_reverted', target: stepId, outcome: 'queue_unavailable' });
    });
  }
}
