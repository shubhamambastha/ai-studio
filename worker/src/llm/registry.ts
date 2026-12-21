import { readFileSync } from 'node:fs';
import { LlmError, type ProviderId } from './types.js';

export interface ModelEntry {
  provider: ProviderId;
  model: string;
  inputPerMTok: number;
  outputPerMTok: number;
  contextTokens: number | null;
  /** Some models cost more above a prompt size (for example Haiku 5.5 above 100,000 tokens). */
  longPrompt?: { aboveInputTokens: number; inputPerMTok: number; outputPerMTok: number };
  /** Set for a model that reasons before it answers: reasoning counts as output, so it gets this much extra room. */
  reasoningTokens?: number;
}

const DEFAULT_PATH = new URL('../../config/models.json', import.meta.url);

export class Registry {
  private entries: ModelEntry[];

  constructor(path: URL | string = DEFAULT_PATH) {
    this.entries = JSON.parse(readFileSync(path, 'utf8')).models;
  }

  /** Throws before any network call when the pair is not listed. */
  get(provider: ProviderId, model: string): ModelEntry {
    const e = this.entries.find((x) => x.provider === provider && x.model === model);
    if (!e) throw new LlmError('invalid_request', `Model "${model}" is not allowed for provider "${provider}"`);
    return e;
  }

  list(provider: ProviderId): ModelEntry[] {
    return this.entries.filter((x) => x.provider === provider);
  }
}

/** The most output tokens one call may produce: the answer allowance plus any reasoning room. */
export const outputCeiling = (e: ModelEntry, maxOutputTokens: number) => maxOutputTokens + (e.reasoningTokens ?? 0);

/** OpenRouter request field that keeps a reasoning model's reasoning within its room. Empty for other models. */
export const reasoningLimit = (e: ModelEntry) => (e.reasoningTokens ? { reasoning: { max_tokens: e.reasoningTokens } } : {});

export function priceUsd(e: ModelEntry, inputTokens: number, outputTokens: number): number {
  const p = e.longPrompt && inputTokens > e.longPrompt.aboveInputTokens ? e.longPrompt : e;
  return (inputTokens * p.inputPerMTok + outputTokens * p.outputPerMTok) / 1e6;
}
