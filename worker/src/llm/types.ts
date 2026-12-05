import type { ZodType } from 'zod';

export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openai_compatible';

export interface AgentModelConfig {
  provider: ProviderId;
  model: string; // must exist in config/models.json for this provider
  temperature: number; // 0 to 1
  maxOutputTokens: number;
  timeoutMs: number;
  outputSchema?: ZodType; // when set, the model must return this shape
  providerOptions?: Record<string, unknown>; // validated per provider (options.ts)
}

/** Claude 5 rejects `temperature` and a forced tool choice, whether it is reached directly or through an OpenAI-compatible gateway. */
export const isClaude = (cfg: Pick<AgentModelConfig, 'provider' | 'model'>) =>
  cfg.provider === 'anthropic' || /(^|\/)claude/.test(cfg.model);

export interface ProviderCredentials {
  apiKey: string;
  baseUrl?: string; // openai_compatible only
}

export type ErrorClass =
  | 'rate_limit'
  | 'overloaded'
  | 'server_error'
  | 'timeout'
  | 'auth'
  | 'invalid_request'
  | 'invalid_output' // structured output failed validation twice
  | 'budget' // refused before any network call
  | 'other';

export class LlmError extends Error {
  constructor(
    public readonly errorClass: ErrorClass,
    message: string,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

/** One row for part 2's POST /internal/model-calls. The caller adds run_id and step_id. */
export interface ModelCallRecord {
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  status: 'ok' | 'error';
  errorClass?: ErrorClass;
  attempt: number;
  promptHash: string;
  promptChars: number;
}

export type CallSink = (record: ModelCallRecord) => void | Promise<void>;
