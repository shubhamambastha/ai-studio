import { BadRequestException, Body, Controller, Get, Put, Query } from '@nestjs/common';
import { Pool } from 'pg';
import { z } from 'zod';
import { writeAudit } from '../audit/audit.js';
import { config } from '../config.js';
import { InjectPool } from '../db/db.module.js';
import { withTransaction } from '../db/tx.js';
import { ModelRegistry } from './registry.js';

const validZone = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
const statusQuery = z.object({ tz: z.string().max(64).refine(validZone, 'Unknown time zone').default('UTC') });
const setActive = z.object({ model: z.string().max(200).nullable() });

const SUMS = (since: string) => `json_build_object(
  'calls', count(*) filter (where created_at >= ${since}),
  'inputTokens', coalesce(sum(input_tokens) filter (where created_at >= ${since}), 0)::int8,
  'outputTokens', coalesce(sum(output_tokens) filter (where created_at >= ${since}), 0)::int8,
  'costUsd', coalesce(sum(cost_usd) filter (where created_at >= ${since}), 0)::float8)`;

// The sidebar's model picker and spend readout. The list is the openrouter rows of models.json.
@Controller('models')
export class ModelsController {
  private readonly registry = new ModelRegistry();

  constructor(@InjectPool() private readonly pool: Pool) {}

  @Get()
  async status(@Query({ schema: statusQuery }) q: { tz: string }) {
    // ponytail: sums all of model_calls on every poll. Add an index on created_at once that table is large.
    const { rows } = await this.pool.query(
      `select (select model from app_settings) as active,
              (select json_build_object('provider', provider, 'model', model, 'at', created_at)
                 from model_calls where status = 'ok' order by created_at desc limit 1) as last,
              ${SUMS(`date_trunc('day', now(), $1)`)} as today,
              ${SUMS(`date_trunc('month', now(), $1)`)} as month
       from model_calls`,
      [q.tz],
    );
    return { ...rows[0], configured: config.configuredProviders.has('openrouter'), models: this.registry.list('openrouter') };
  }

  /** null goes back to each agent's own model. Runs already started keep the model they started with. */
  @Put('active')
  async setActive(@Body({ schema: setActive }) body: { model: string | null }) {
    if (body.model !== null) {
      if (!this.registry.has('openrouter', body.model)) {
        throw new BadRequestException({ code: 'AGENT_MODEL_NOT_ALLOWED', message: `The model '${body.model}' is not in the model registry.`, fields: { model: 'Unknown model' } });
      }
      if (!config.configuredProviders.has('openrouter')) {
        throw new BadRequestException({ code: 'AGENT_PROVIDER_NOT_CONFIGURED', message: 'OPENROUTER_API_KEY is not set, so OpenRouter models cannot run.', fields: { model: 'OpenRouter has no API key' } });
      }
    }
    return withTransaction(this.pool, async (db) => {
      const { rows } = await db.query(
        `update app_settings s set model = $1, updated_at = now() from (select model from app_settings) old
         returning old.model as "from", s.model as "to"`,
        [body.model],
      );
      await writeAudit(db, { actor: 'owner', action: 'model.active_changed', target: 'all_agents', outcome: 'updated', detail: rows[0] });
      return { active: rows[0].to };
    });
  }
}
