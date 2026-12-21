import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatOpenAI } from '@langchain/openai';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { assertNoLangsmith } from './guard.js';
import { validateProviderOptions } from './options.js';
import { outputCeiling, reasoningLimit, Registry } from './registry.js';
import { isClaude, type AgentModelConfig, type ProviderCredentials } from './types.js';

const registry = new Registry();
const OPENROUTER_URL = 'https://openrouter.ai/api/v1';

/**
 * Builds the LangChain chat model. No network call happens here.
 * Retries are off (maxRetries 0): call.ts owns retries so every attempt is recorded.
 * Tools and structured output are applied per call in call.ts.
 */
export function createChatModel(cfg: AgentModelConfig, creds: ProviderCredentials, reg: Registry = registry): BaseChatModel {
  assertNoLangsmith();
  const entry = reg.get(cfg.provider, cfg.model);
  const opts = validateProviderOptions(cfg.provider, cfg.providerOptions);
  const base = { model: cfg.model, apiKey: creds.apiKey, temperature: cfg.temperature, maxRetries: 0, ...opts };

  switch (cfg.provider) {
    case 'anthropic':
      // Claude 5 models reject `temperature` (400 "deprecated for this model", checked 2026-11-29 on all four), so it is not sent.
      return new ChatAnthropic({ model: cfg.model, apiKey: creds.apiKey, maxRetries: 0, ...opts, maxTokens: cfg.maxOutputTokens });
    case 'openai':
      return new ChatOpenAI({ ...base, maxTokens: cfg.maxOutputTokens, timeout: cfg.timeoutMs });
    case 'openrouter':
      // A Claude model through OpenRouter rejects temperature just as it does directly, so leave it out.
      // A model that reasons first spends output tokens on it, so it gets its reasoning room on top (models.json).
      return new ChatOpenAI({
        ...base,
        ...(isClaude(cfg) ? { temperature: undefined } : {}),
        maxTokens: outputCeiling(entry, cfg.maxOutputTokens),
        modelKwargs: reasoningLimit(entry),
        timeout: cfg.timeoutMs,
        configuration: { baseURL: OPENROUTER_URL, defaultHeaders: { 'X-Title': 'AI Studio' } },
      });
    case 'gemini':
      return new ChatGoogleGenerativeAI({ ...base, maxOutputTokens: cfg.maxOutputTokens });
  }
}
