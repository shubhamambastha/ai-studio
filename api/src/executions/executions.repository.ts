import { Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../db/db.module.js';
import { groupByStep } from './group.js';

// An execution is one step of a run. Prompts are never stored: a model call carries only a hash and a size.
const STEP = `s.id, s.run_id as "runId", s.position, s.name, s.agent_id as "agentId", a.name as "agentName", s.status, s.attempts,
  s.provider, s.model, s.input_tokens as "inputTokens", s.output_tokens as "outputTokens", s.cost_usd as "costUsd", s.error,
  s.started_at as "startedAt", s.finished_at as "finishedAt",
  (extract(epoch from (s.finished_at - s.started_at)) * 1000)::int as "durationMs"`;
const MODEL_CALL = `id, step_id as "stepId", provider, model, input_tokens as "inputTokens", output_tokens as "outputTokens",
  cost_usd as "costUsd", latency_ms as "latencyMs", status, error_class as "errorClass", attempt,
  prompt_hash as "promptHash", prompt_chars as "promptChars", created_at as "createdAt"`;
const TOOL_CALL = `id, step_id as "stepId", tool_name as "toolName", input_redacted as "inputRedacted", output_summary as "outputSummary",
  status, error, duration_ms as "durationMs", created_at as "createdAt"`;
// Sums of numeric(10,4) money as fixed 4-place strings, like every other cost in the API.
const SUMS = `count(*)::int as calls, coalesce(sum(input_tokens), 0)::int as "inputTokens", coalesce(sum(output_tokens), 0)::int as "outputTokens",
  coalesce(sum(cost_usd), 0)::numeric(12,4)::text as "costUsd", (count(*) filter (where status = 'error'))::int as errors`;

@Injectable()
export class ExecutionsRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  private async assertRun(runId: string) {
    if (!((await this.pool.query('select 1 from runs where id = $1', [runId])).rowCount ?? 0)) throw new NotFoundException('Run not found');
  }

  /** Token and cost totals for a run: overall, by step and by provider. Taken from the model calls, which are the record of spend. */
  async totals(runId: string) {
    const [all, byProvider, byStep] = await Promise.all([
      this.pool.query(`select ${SUMS} from model_calls where run_id = $1`, [runId]),
      this.pool.query(`select provider, ${SUMS} from model_calls where run_id = $1 group by provider order by provider`, [runId]),
      this.pool.query(
        `select t.*, s.name, s.position
         from (select step_id as "stepId", ${SUMS} from model_calls where run_id = $1 group by step_id) t
         left join steps s on s.id = t."stepId" order by s.position nulls last`,
        [runId],
      ),
    ]);
    return { ...all.rows[0], byProvider: byProvider.rows, byStep: byStep.rows };
  }

  async list(runId: string) {
    await this.assertRun(runId);
    const [steps, modelCalls, toolCalls, totals] = await Promise.all([
      this.pool.query(`select ${STEP} from steps s left join agents a on a.id = s.agent_id where s.run_id = $1 order by s.position`, [runId]),
      this.pool.query(`select ${MODEL_CALL} from model_calls where run_id = $1 order by created_at, id`, [runId]),
      this.pool.query(`select ${TOOL_CALL} from tool_calls where run_id = $1 order by created_at, id`, [runId]),
      this.totals(runId),
    ]);
    return { ...groupByStep(steps.rows, modelCalls.rows, toolCalls.rows), totals };
  }

  /** One execution with its input and output too. The list leaves those out, because they can be long. */
  async get(id: string) {
    const { rows } = await this.pool.query(`select ${STEP}, s.input, s.output from steps s left join agents a on a.id = s.agent_id where s.id = $1`, [id]);
    if (!rows[0]) throw new NotFoundException('Execution not found');
    const [modelCalls, toolCalls] = await Promise.all([
      this.pool.query(`select ${MODEL_CALL} from model_calls where step_id = $1 order by created_at, id`, [id]),
      this.pool.query(`select ${TOOL_CALL} from tool_calls where step_id = $1 order by created_at, id`, [id]),
    ]);
    return { ...rows[0], modelCalls: modelCalls.rows, toolCalls: toolCalls.rows };
  }

  async modelCalls(runId: string) {
    await this.assertRun(runId);
    const [items, totals] = await Promise.all([
      this.pool.query(`select ${MODEL_CALL} from model_calls where run_id = $1 order by created_at, id`, [runId]),
      this.totals(runId),
    ]);
    return { items: items.rows, totals };
  }
}
