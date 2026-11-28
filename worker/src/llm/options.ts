import { z } from 'zod';
import { LlmError, type ProviderId } from './types.js';

// Allowlist per provider. .strict() rejects any other key before a call is made.
const topP = z.number().min(0).max(1);
const penalty = z.number().min(-2).max(2);
const openaiLike = z.object({ topP: topP.optional(), frequencyPenalty: penalty.optional(), presencePenalty: penalty.optional() }).strict();
const topPK = z.object({ topP: topP.optional(), topK: z.number().int().positive().optional() }).strict();

const SCHEMAS: Record<ProviderId, z.ZodType<Record<string, unknown>>> = {
  anthropic: topPK,
  gemini: topPK,
  openai: openaiLike,
  openai_compatible: openaiLike,
};

export function validateProviderOptions(provider: ProviderId, options: Record<string, unknown> = {}): Record<string, unknown> {
  const r = SCHEMAS[provider].safeParse(options);
  if (!r.success) {
    throw new LlmError('invalid_request', `Bad providerOptions for ${provider}: ${r.error.issues.map((i) => i.message).join('; ')}`);
  }
  return r.data;
}
