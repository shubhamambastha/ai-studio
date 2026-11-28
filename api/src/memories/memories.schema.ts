import { z } from 'zod';

export const KINDS = ['brand', 'fact', 'feedback', 'decision'] as const;

// Memory is reused in prompts, so its size is bounded (docs/security.md, T13: memory poisoning).
const content = z.string().trim().min(1, 'content is required').max(5000, 'content is at most 5000 characters');
const workspaceId = z.uuid({ error: 'workspaceId is required' });

export const listMemoriesQuery = z.object({
  workspaceId,
  kind: z.enum(KINDS).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

// Every route that names one memory also names its workspace. A memory is found only inside that workspace.
export const scopeQuery = z.object({ workspaceId });

export const createMemorySchema = z.strictObject({ workspaceId, kind: z.enum(KINDS), content });

export const updateMemorySchema = z
  .strictObject({ kind: z.enum(KINDS), content })
  .partial()
  .refine((p) => p.kind !== undefined || p.content !== undefined, { message: 'Send content or kind' });

export type ListMemoriesQuery = z.infer<typeof listMemoriesQuery>;
export type CreateMemory = z.infer<typeof createMemorySchema>;
export type UpdateMemory = z.infer<typeof updateMemorySchema>;
