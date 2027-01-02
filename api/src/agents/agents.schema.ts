import { z } from 'zod';
import { MAX_OUTPUT_TOKENS, MAX_PROMPT_CHARS, OUTPUT_SCHEMAS, PROVIDERS } from './catalog.js';

// Shape rules only. Rules that need the server's policy (tools, models, keys) are in agents.service.ts.
const base = {
  name: z.string().trim().min(1, 'name is required').max(80),
  purpose: z.string().trim().min(1, 'purpose is required').max(500),
  systemPrompt: z.string().min(1, 'systemPrompt is required').max(MAX_PROMPT_CHARS, `systemPrompt is at most ${MAX_PROMPT_CHARS} characters`),
  provider: z.enum(PROVIDERS),
  model: z.string().min(1, 'model is required').max(100),
  temperature: z.number().min(0, 'temperature is between 0 and 1').max(1, 'temperature is between 0 and 1'),
  maxOutputTokens: z.number().int().min(1).max(MAX_OUTPUT_TOKENS),
  allowedTools: z.array(z.string().max(60)).max(30),
  memoryScope: z.literal('workspace'),
  outputSchema: z.enum(OUTPUT_SCHEMAS).nullable(),
  providerOptions: z.record(z.string(), z.unknown()),
  executionPermissions: z.strictObject({ externalWrites: z.boolean().default(false), network: z.boolean().default(false) }),
  enabled: z.boolean(),
};

export const createAgentSchema = z.strictObject({
  workspaceId: z.uuid(),
  name: base.name,
  purpose: base.purpose,
  systemPrompt: base.systemPrompt,
  provider: base.provider,
  model: base.model,
  temperature: base.temperature.default(0.2),
  maxOutputTokens: base.maxOutputTokens.default(2048),
  allowedTools: base.allowedTools.default([]),
  memoryScope: base.memoryScope.default('workspace'),
  outputSchema: base.outputSchema.default(null),
  providerOptions: base.providerOptions.default({}),
  executionPermissions: base.executionPermissions.default({ externalWrites: false, network: false }),
  enabled: base.enabled.default(true),
});

// A patch can change any field except the workspace.
export const updateAgentSchema = z.strictObject(base).partial();

export const draftAgentSchema = z.strictObject({
  workspaceId: z.uuid(),
  description: z.string().trim().min(10, 'Describe the agent in a sentence or two').max(4000),
});

export const listAgentsQuery = z.object({ workspaceId: z.uuid().optional() });

export type CreateAgent = z.infer<typeof createAgentSchema>;
export type DraftAgent = z.infer<typeof draftAgentSchema>;
export type UpdateAgent = z.infer<typeof updateAgentSchema>;
