import { z } from 'zod';

const workspaceId = z.uuid({ error: 'workspaceId is required' });

export const scopeQuery = z.object({ workspaceId });
export const searchQuery = z.object({ q: z.string().trim().min(2, 'Type at least 2 characters').max(100) });
export const addCompetitor = z.strictObject({ workspaceId, channel: z.string().trim().min(1, 'Give a channel').max(300) });

export type AddCompetitor = z.infer<typeof addCompetitor>;
