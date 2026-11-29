import { z } from 'zod';

export const driveAuthorize = z.object({
  clientId: z.string().trim().min(10).max(200).regex(/^[\w.-]+$/, 'A Google client ID has letters, digits, dots and dashes only'),
  clientSecret: z.string().trim().min(8).max(200).regex(/^[\w-]+$/, 'A Google client secret has letters, digits, dashes and underscores only'),
});
export type DriveAuthorize = z.infer<typeof driveAuthorize>;

export const callbackQuery = z.object({ code: z.string().max(2000).optional(), state: z.string().max(200).optional(), error: z.string().max(200).optional() });
export type CallbackQuery = z.infer<typeof callbackQuery>;

export const integrationHealth = z.object({ health: z.enum(['healthy', 'needs_reauth']), reason: z.string().max(500).optional() });
export type IntegrationHealth = z.infer<typeof integrationHealth>;
