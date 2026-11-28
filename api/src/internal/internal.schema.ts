import { z } from 'zod';
import { PROVIDERS } from '../agents/catalog.js';
import { STATUSES } from '../runs/runs.schema.js';

// Bodies from the worker (worker/src/api.ts is the typed source). Unknown keys are dropped, not rejected,
// so a newer worker can send an extra field to an older API. `any` is a JSON value the API stores as it is.
const id = z.uuid();
const nonNeg = z.number().min(0);
const int = z.number().int().min(0);
const json = z.any();

export const STEP_STATUSES = ['queued', 'running', 'waiting_approval', 'done', 'failed', 'skipped'] as const;
export const EVENT_TYPES = [
  'run.status_changed', 'step.started', 'step.finished', 'model.turn', 'tool.called',
  'approval.opened', 'approval.decided', 'artifact.created', 'budget.warning', 'run.failed',
] as const;

export const runIdQuery = z.object({ status: z.enum(STATUSES).optional() });
export const setRunStatus = z.object({ status: z.enum(STATUSES), error: z.string().max(5000).optional(), reason: z.enum(['budget', 'error']).optional() });

export const upsertStep = z.object({
  runId: id, position: z.number().int().min(0).max(10_000), name: z.string().min(1).max(100), agentId: id.optional(), input: json.optional(),
});
export const patchStep = z.object({
  status: z.enum(STEP_STATUSES).optional(), output: json.optional(), attempts: int.optional(),
  provider: z.string().max(40).optional(), model: z.string().max(100).optional(),
  inputTokens: int.optional(), outputTokens: int.optional(), costUsd: nonNeg.optional(), error: z.string().max(5000).optional(),
});

export const saveArtifact = z.object({ runId: id, stepId: id.optional(), kind: z.string().min(1).max(60), content: json.refine((v) => v !== undefined, 'content is required') });
export const approveArtifact = z.object({ approved: z.literal(true) });

export const openApproval = z.object({ runId: id, stepId: id.optional(), key: z.string().min(1).max(200), action: z.string().min(1).max(200), preview: json.optional() });

export const modelCall = z.object({
  runId: id, stepId: id.optional(), provider: z.enum(PROVIDERS), model: z.string().min(1).max(100),
  inputTokens: int, outputTokens: int, costUsd: nonNeg, latencyMs: int.optional(), status: z.enum(['ok', 'error']),
  errorClass: z.string().max(40).optional(), attempt: z.number().int().min(1).default(1),
  promptHash: z.string().max(100).optional(), promptChars: int.optional(),
});
export const toolCall = z.object({
  runId: id, stepId: id.optional(), toolName: z.string().min(1).max(60), inputRedacted: json.optional(),
  outputSummary: z.string().max(5000).optional(), status: z.enum(['ok', 'error']), error: z.string().max(5000).optional(), durationMs: int.optional(),
});
export const event = z.object({ runId: id, type: z.enum(EVENT_TYPES), stepId: id.optional(), data: json.optional() });

export type SetRunStatus = z.infer<typeof setRunStatus>;
export type UpsertStep = z.infer<typeof upsertStep>;
export type PatchStep = z.infer<typeof patchStep>;
export type SaveArtifact = z.infer<typeof saveArtifact>;
export type OpenApproval = z.infer<typeof openApproval>;
export type ModelCall = z.infer<typeof modelCall>;
export type ToolCall = z.infer<typeof toolCall>;
export type RunEvent = z.infer<typeof event>;
