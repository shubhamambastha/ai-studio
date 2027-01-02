import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { InjectPool } from '../db/db.module.js';
import { withTransaction } from '../db/tx.js';
import type { CreateAgent, UpdateAgent } from './agents.schema.js';

const SUMMARY = `id, workspace_id as "workspaceId", name, purpose, provider, model, enabled`;
const FULL = `${SUMMARY}, system_prompt as "systemPrompt", temperature::float8 as temperature,
  max_output_tokens as "maxOutputTokens", allowed_tools as "allowedTools", memory_scope as "memoryScope",
  output_schema as "outputSchema", provider_options as "providerOptions",
  execution_permissions as "executionPermissions", created_at as "createdAt"`;

// Patch field -> column. Only these names ever reach the SQL text.
const COLUMN: Record<keyof UpdateAgent, string> = {
  name: 'name', purpose: 'purpose', systemPrompt: 'system_prompt', provider: 'provider', model: 'model',
  temperature: 'temperature', maxOutputTokens: 'max_output_tokens', allowedTools: 'allowed_tools',
  memoryScope: 'memory_scope', outputSchema: 'output_schema', providerOptions: 'provider_options',
  executionPermissions: 'execution_permissions', enabled: 'enabled',
};
const JSON_COLUMNS = new Set(['output_schema', 'provider_options', 'execution_permissions']);
// A JS null becomes SQL NULL, not a JSON null.
const encode = (column: string, v: unknown) => (JSON_COLUMNS.has(column) && v !== null ? JSON.stringify(v) : v);

@Injectable()
export class AgentsRepository {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async list(opts: { workspaceId?: string; enabledOnly?: boolean } = {}) {
    const { rows } = await this.pool.query(
      `select ${SUMMARY} from agents
       where ($1::uuid is null or workspace_id = $1) and (not $2 or enabled)
       order by created_at, name`,
      [opts.workspaceId ?? null, opts.enabledOnly ?? false],
    );
    return rows;
  }

  /** The enabled agents of a workspace in the shape the worker takes (worker/src/types.ts AgentConfig), keyed by name. */
  async snapshot(workspaceId: string) {
    const { rows } = await this.pool.query(
      // The model picked in the sidebar (app_settings.model), when set, replaces every agent's own.
      `select a.id, a.name, a.system_prompt as "systemPrompt", a.temperature::float8 as temperature,
              case when s.model is null then a.provider else 'openrouter' end as provider, coalesce(s.model, a.model) as model,
              a.max_output_tokens as "maxOutputTokens", a.output_schema as "outputSchema",
              case when s.model is null then a.provider_options else '{}'::jsonb end as "providerOptions", a.allowed_tools as "allowedTools"
       from agents a left join app_settings s on true where a.workspace_id = $1 and a.enabled order by a.name`,
      [workspaceId],
    );
    return Object.fromEntries(rows.map((a) => [a.name, { ...a, outputSchema: a.outputSchema ?? undefined }]));
  }

  async get(id: string) {
    const { rows } = await this.pool.query(`select ${FULL} from agents where id = $1`, [id]);
    return rows[0] ?? null;
  }

  /** What the drafting model needs to know. `model` is the one picked in the sidebar, if any. Null when there is no such workspace. */
  async draftContext(workspaceId: string): Promise<{ workspace: string; model: string | null; takenNames: string[] } | null> {
    const { rows } = await this.pool.query(
      `select w.title as workspace, (select model from app_settings) as model,
              array(select name from agents where workspace_id = w.id order by name) as "takenNames"
       from workspaces w where w.id = $1`,
      [workspaceId],
    );
    return rows[0] ?? null;
  }

  async workspaceExists(id: string) {
    return ((await this.pool.query('select 1 from workspaces where id = $1', [id])).rowCount ?? 0) > 0;
  }

  /** Pipelines refer to agents by name, so a name must be unique inside its workspace. */
  async nameTaken(workspaceId: string, name: string, exceptId?: string) {
    const { rowCount } = await this.pool.query(
      'select 1 from agents where workspace_id = $1 and name = $2 and ($3::uuid is null or id <> $3)',
      [workspaceId, name, exceptId ?? null],
    );
    return (rowCount ?? 0) > 0;
  }

  async insert(a: CreateAgent) {
    return withTransaction(this.pool, async (db) => {
      const { rows } = await db.query(
        `insert into agents (workspace_id, name, purpose, system_prompt, provider, model, temperature, max_output_tokens,
                             allowed_tools, memory_scope, output_schema, provider_options, execution_permissions, enabled)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9::text[], $10, $11::jsonb, $12::jsonb, $13::jsonb, $14)
         returning ${FULL}`,
        [
          a.workspaceId, a.name, a.purpose, a.systemPrompt, a.provider, a.model, a.temperature, a.maxOutputTokens,
          a.allowedTools, a.memoryScope, encode('output_schema', a.outputSchema), JSON.stringify(a.providerOptions),
          JSON.stringify(a.executionPermissions), a.enabled,
        ],
      );
      await writeAudit(db, {
        actor: 'owner', action: 'agent.created', target: rows[0].id, outcome: 'created',
        detail: { workspaceId: a.workspaceId, name: a.name, provider: a.provider, model: a.model, enabled: a.enabled },
      });
      return rows[0];
    });
  }

  /** The audit event names the fields that changed, never their values: a prompt is long and may be private. */
  async update(id: string, patch: UpdateAgent) {
    const entries = Object.entries(patch) as [keyof UpdateAgent, unknown][];
    if (!entries.length) return this.get(id);
    const sets = entries.map(([k], i) => {
      const c = COLUMN[k];
      return `${c} = $${i + 2}${JSON_COLUMNS.has(c) ? '::jsonb' : ''}`;
    });
    return withTransaction(this.pool, async (db) => {
      const { rows } = await db.query(`update agents set ${sets.join(', ')} where id = $1 returning ${FULL}`, [
        id,
        ...entries.map(([k, v]) => encode(COLUMN[k], v)),
      ]);
      if (!rows[0]) return null;
      await writeAudit(db, {
        actor: 'owner', action: 'agent.updated', target: id, outcome: 'updated',
        detail: { workspaceId: rows[0].workspaceId, changed: entries.map(([k]) => k) },
      });
      return rows[0];
    });
  }
}
