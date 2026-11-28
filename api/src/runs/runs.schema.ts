import { z } from 'zod';

export const STATUSES = ['queued', 'running', 'waiting_approval', 'done', 'failed', 'cancelled'] as const;

// Money is a decimal string (docs/api.md). The upper limit is checked against MAX_RUN_BUDGET_USD in the service.
export const startRunSchema = z.strictObject({
  pipelineId: z.uuid(),
  input: z.record(z.string(), z.unknown(), { error: 'input must be an object' }),
  budgetUsd: z.string().regex(/^\d{1,6}(\.\d{1,4})?$/, 'budgetUsd is a decimal string such as "2.00"').optional(),
});

export const listRunsQuery = z.object({
  workspaceId: z.uuid().optional(),
  status: z.enum(STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(200).optional(),
});

export type StartRun = z.infer<typeof startRunSchema>;
export type ListRunsQuery = z.infer<typeof listRunsQuery>;
