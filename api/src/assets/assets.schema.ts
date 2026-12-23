import { z } from 'zod';

export const listAssetsQuery = z.object({
  source: z.enum(['drive', 'nas', 'render']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(300).optional(),
});

export type ListAssetsQuery = z.infer<typeof listAssetsQuery>;
