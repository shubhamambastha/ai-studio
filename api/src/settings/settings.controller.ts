import { Controller, Get } from '@nestjs/common';
import { Pool } from 'pg';
import { PROVIDERS } from '../agents/catalog.js';
import { config } from '../config.js';
import { InjectPool } from '../db/db.module.js';

// The rules this server really runs by, for the Settings and setup screens. Read-only, and never a key: only whether one is set.
@Controller('settings')
export class SettingsController {
  constructor(@InjectPool() private readonly pool: Pool) {}

  @Get()
  async get() {
    // A row with no workspace is the default for all of them, so it comes first.
    const { rows } = await this.pool.query(
      `select p.id, p.action_type as "actionType", p.requires_approval as "requiresApproval", w.title as "workspaceTitle"
       from approval_policies p left join workspaces w on w.id = p.workspace_id
       order by p.action_type, w.title nulls first`,
    );
    return {
      providers: PROVIDERS.map((id) => ({ id, configured: config.configuredProviders.has(id) })),
      approvalPolicies: rows,
      budgets: { defaultRunUsd: config.defaultRunBudgetUsd, maxRunUsd: config.maxRunBudgetUsd },
    };
  }
}
