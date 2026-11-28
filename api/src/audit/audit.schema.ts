import { z } from 'zod';

const date = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Not a date');

export const listAuditQuery = z.object({
  // `approval` matches approval.decided and approval.decision_reverted; `approval.decided` matches that one only.
  action: z.string().min(1).max(100).optional(),
  from: date.optional(), // inclusive
  to: date.optional(), // exclusive
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(100).optional(),
});

export type ListAuditQuery = z.infer<typeof listAuditQuery>;
