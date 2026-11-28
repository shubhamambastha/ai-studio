import { z } from 'zod';

export const listApprovalsQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  workspaceId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const decisionSchema = z
  .strictObject({
    decision: z.enum(['approved', 'rejected']),
    note: z.string().trim().max(2000).optional(),
    choice: z.string().trim().min(1).max(200).optional(),
  })
  // The note is what the step reruns with, so a rejection without one can't be acted on (docs/api.md).
  .refine((d) => d.decision === 'approved' || !!d.note, { path: ['note'], message: 'A note is required when rejecting' });

export type ListApprovalsQuery = z.infer<typeof listApprovalsQuery>;
export type Decision = z.infer<typeof decisionSchema>;
