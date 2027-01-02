import { z } from 'zod';

// Server-side policy for agent configuration (AG-05). Tool access is never set by prompt text.

// Keep in sync with the tool catalog in docs/agents.md. Names the worker has not built yet are still allowed here.
export const TOOLS = [
  'memory_read', 'artifact_read', 'web_search', 'web_fetch', 'youtube_read', 'video_watch', 'vidiq_keywords', 'vidiq_outliers', 'vidiq_title_score', 'transcript_read',
  'drive_list', 'clickup_propose', 'drive_propose_upload', 'notify_propose',
] as const;

// Names in docs/output-schemas.md. The worker validates the real shape.
export const OUTPUT_SCHEMAS = [
  'ideas', 'research', 'script', 'brief', 'market_research', 'stack_options', 'prd', 'user_stories',
  'ticket_batch', 'shot_list', 'instagram_drafts', 'fact_check', 'cut_plan',
] as const;

export const PROVIDERS = ['anthropic', 'openai', 'gemini', 'openrouter'] as const;
export type Provider = (typeof PROVIDERS)[number];

// models.json has no per-model output limit, so this only catches typos.
// ponytail: add a maxOutputTokens field per model to models.json and check against it.
export const MAX_OUTPUT_TOKENS = 128_000;
export const MAX_PROMPT_CHARS = 20_000;

// Mirrors worker/src/llm/options.ts. Update both together.
const topP = z.number().min(0).max(1);
const penalty = z.number().min(-2).max(2);
const openaiLike = z.strictObject({ topP: topP.optional(), frequencyPenalty: penalty.optional(), presencePenalty: penalty.optional() });
const topPK = z.strictObject({ topP: topP.optional(), topK: z.number().int().positive().optional() });
export const PROVIDER_OPTIONS: Record<Provider, z.ZodType> = {
  anthropic: topPK,
  gemini: topPK,
  openai: openaiLike,
  openrouter: openaiLike,
};
