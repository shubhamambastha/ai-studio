import { Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { AgentsRepository } from '../agents/agents.repository.js';
import { config } from '../config.js';
import { InjectPool } from '../db/db.module.js';
import { redact } from './redact.js';
import type { ModelCall, OpenApproval, RegisterAsset, PatchStep, SaveArtifact, SetRunStatus, ToolCall, UpsertStep } from './internal.schema.js';

// Patch field -> column. Only these names ever reach the SQL text.
const STEP_COLUMN: Record<keyof PatchStep, string> = {
  status: 'status', output: 'output', attempts: 'attempts', provider: 'provider', model: 'model',
  inputTokens: 'input_tokens', outputTokens: 'output_tokens', costUsd: 'cost_usd', error: 'error',
};

const notFound = (what: string) => new NotFoundException(`${what} not found`);

@Injectable()
export class InternalRepository {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly agents: AgentsRepository,
  ) {}

  /** Everything the worker needs to run: the run, the agents as they were at start, and the workspace's memories. */
  async context(runId: string) {
    const { rows } = await this.pool.query(
      `select r.workspace_id as "workspaceId", p.name as "pipelineName", p.version as "pipelineVersion", p.definition->'items' as items,
              r.input, r.budget_usd::float8 as "budgetUsd", r.agent_snapshot as agents
       from runs r join pipelines p on p.id = r.pipeline_id where r.id = $1`,
      [runId],
    );
    const run = rows[0];
    if (!run) throw notFound('Run');
    const memories = await this.pool.query(
      `select id, workspace_id as "workspaceId", kind, content from memories
       where workspace_id = $1 and (expires_at is null or expires_at > now())
       order by created_at desc limit 200`,
      [run.workspaceId],
    );
    return {
      runId,
      workspaceId: run.workspaceId,
      pipeline: { name: run.pipelineName, version: run.pipelineVersion, items: run.items ?? undefined },
      input: run.input,
      budgetUsd: run.budgetUsd ?? Number(config.defaultRunBudgetUsd),
      // Runs created before snapshots existed get the agents as they are now.
      agents: run.agents ?? (await this.agents.snapshot(run.workspaceId)),
      memories: memories.rows,
    };
  }

  async flags(runId: string) {
    const { rows } = await this.pool.query(
      `select cancel_requested as "cancelRequested",
              (select coalesce(sum(cost_usd), 0)::float8 from model_calls where run_id = r.id) as "spentUsd"
       from runs r where id = $1`,
      [runId],
    );
    if (!rows[0]) throw notFound('Run');
    return rows[0];
  }

  async runIdsWithStatus(status: string) {
    const { rows } = await this.pool.query('select id from runs where status = $1 order by created_at', [status]);
    return { ids: rows.map((r) => r.id as string) };
  }

  /** `done` and `cancelled` are final: a late update (a start job for a run cancelled while queued) changes nothing.
   *  `failed` is not final, because retrying a failed step runs the run again. */
  async setRunStatus(runId: string, s: SetRunStatus) {
    const { rowCount } = await this.pool.query(
      `update runs set status = $2, error = $3, updated_at = now() where id = $1 and status not in ('done', 'cancelled')`,
      [runId, s.status, s.error ?? null],
    );
    if (!rowCount && !(await this.exists('runs', runId))) throw notFound('Run');
  }

  /** Idempotent on (run, position): a node that runs again gets the same step back. */
  async upsertStep(s: UpsertStep) {
    const { rows } = await this.pool.query(
      `insert into steps (run_id, position, name, agent_id, input)
       values ($1, $2, $3, $4::uuid, coalesce($5::jsonb, '{}'::jsonb))
       on conflict (run_id, position) do update set position = steps.position
       returning id`,
      [s.runId, s.position, s.name, s.agentId ?? null, s.input === undefined ? null : JSON.stringify(s.input)],
    );
    return { id: rows[0].id as string };
  }

  async patchStep(id: string, p: PatchStep) {
    const entries = (Object.entries(p) as [keyof PatchStep, unknown][]).filter(([, v]) => v !== undefined);
    const sets = entries.map(([k], i) => `${STEP_COLUMN[k]} = $${i + 2}${k === 'output' ? '::jsonb' : ''}`);
    if (p.status) {
      // Timing follows from the status, so the worker doesn't have to send it.
      const n = entries.findIndex(([k]) => k === 'status') + 2;
      if (p.status === 'done' && p.error === undefined) sets.push('error = null'); // a retried step that succeeded drops its old error
      sets.push(
        `started_at = case when $${n}::text = 'running' then coalesce(started_at, now()) else started_at end`,
        `finished_at = case when $${n}::text in ('done', 'failed', 'skipped') then now() else finished_at end`,
      );
    }
    const values = entries.map(([k, v]) => (k === 'output' ? JSON.stringify(v) : v));
    const { rowCount } = sets.length
      ? await this.pool.query(`update steps set ${sets.join(', ')} where id = $1`, [id, ...values])
      : await this.pool.query('select 1 from steps where id = $1', [id]);
    if (!rowCount) throw notFound('Step');
  }

  async saveArtifact(a: SaveArtifact) {
    const checksum = createHash('sha256').update(JSON.stringify(a.content)).digest('hex');
    const { rows } = await this.pool.query(
      `insert into artifacts (run_id, step_id, workspace_id, kind, content, checksum)
       select r.id, $2::uuid, r.workspace_id, $3, $4::jsonb, $5 from runs r where r.id = $1
       returning id`,
      [a.runId, a.stepId ?? null, a.kind, JSON.stringify(a.content), checksum],
    );
    if (!rows[0]) throw notFound('Run');
    return { id: rows[0].id as string };
  }

  async getArtifact(id: string) {
    const { rows } = await this.pool.query('select id, kind, content, approved, workspace_id as "workspaceId" from artifacts where id = $1', [id]);
    if (!rows[0]) throw notFound('Artifact');
    return rows[0];
  }

  async approveArtifact(id: string, approved: true) {
    const { rowCount } = await this.pool.query(
      'update artifacts set approved = $2, approved_at = coalesce(approved_at, now()) where id = $1',
      [id, approved],
    );
    if (!rowCount) throw notFound('Artifact');
  }

  /** Idempotent on `key`: opening the same gate again after a restart returns the same approval. */
  async openApproval(a: OpenApproval) {
    const { rows } = await this.pool.query(
      `insert into approvals (run_id, step_id, key, requested_action, preview)
       values ($1, $2::uuid, $3, $4, coalesce($5::jsonb, '{}'::jsonb))
       on conflict (key) do nothing returning id`,
      [a.runId, a.stepId ?? null, a.key, a.action, a.preview === undefined ? null : JSON.stringify(a.preview)],
    );
    if (rows[0]) return { id: rows[0].id as string, created: true };
    const existing = await this.pool.query('select id from approvals where key = $1', [a.key]);
    return { id: existing.rows[0].id as string, created: false };
  }

  /** Records the call and adds its cost to the run's spend, if it has a run, in one statement. */
  async recordModelCall(c: ModelCall) {
    await this.pool.query(
      `with ins as (
         insert into model_calls (run_id, step_id, provider, model, input_tokens, output_tokens, cost_usd, latency_ms,
                                  status, error_class, attempt, prompt_hash, prompt_chars)
         values ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         returning cost_usd)
       update runs set spent_usd = spent_usd + (select cost_usd from ins), updated_at = now() where id = $1`,
      [c.runId ?? null, c.stepId ?? null, c.provider, c.model, c.inputTokens, c.outputTokens, c.costUsd, c.latencyMs ?? null,
       c.status, c.errorClass ?? null, c.attempt, c.promptHash ?? null, c.promptChars ?? null],
    );
  }

  async recordToolCall(c: ToolCall) {
    await this.pool.query(
      `insert into tool_calls (run_id, step_id, tool_name, input_redacted, output_summary, status, error, duration_ms)
       values ($1, $2::uuid, $3, $4::jsonb, $5, $6, $7, $8)`,
      [c.runId, c.stepId ?? null, c.toolName, c.inputRedacted === undefined ? null : JSON.stringify(redact(c.inputRedacted)),
       c.outputSummary ?? null, c.status, c.error ?? null, c.durationMs ?? null],
    );
  }

  private async exists(table: 'runs', id: string) {
    return ((await this.pool.query(`select 1 from ${table} where id = $1`, [id])).rowCount ?? 0) > 0;
  }

  /** Idempotent on source + source_ref + sha256 (migration 011): a repeat after a lost reply returns the same id. */
  async registerAsset(a: RegisterAsset) {
    const { rows } = await this.pool.query(
      `insert into assets (storage_uri, mime_type, size_bytes, sha256, source, source_ref) values ($1, $2, $3, $4, $5, $6)
       on conflict (source, source_ref, sha256) where source_ref is not null and sha256 is not null
       do update set storage_uri = excluded.storage_uri
       returning id`,
      [a.storageUri, a.mimeType ?? null, a.sizeBytes, a.sha256, a.source, a.sourceRef],
    );
    return { id: rows[0].id as string };
  }
}
