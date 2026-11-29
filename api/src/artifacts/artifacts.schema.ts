import { z } from 'zod';

const date = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Not a date');

export const listArtifactsQuery = z.object({
  workspaceId: z.uuid().optional(),
  kind: z.string().min(1).max(60).optional(),
  runId: z.uuid().optional(),
  approved: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  from: date.optional(), // inclusive
  to: date.optional(), // exclusive
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(300).optional(),
});

export type ListArtifactsQuery = z.infer<typeof listArtifactsQuery>;
