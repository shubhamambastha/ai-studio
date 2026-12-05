import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatOpenAI } from '@langchain/openai';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { assertNoLangsmith } from './guard.js';
import { validateProviderOptions } from './options.js';
import { Registry } from './registry.js';
import { isClaude, LlmError, type AgentModelConfig, type ProviderCredentials } from './types.js';

const registry = new Registry();

/**
 * Builds the LangChain chat model. No network call happens here.
 * Retries are off (maxRetries 0): call.ts owns retries so every attempt is recorded.
 * Tools and structured output are applied per call in call.ts.
 */
export function createChatModel(cfg: AgentModelConfig, creds: ProviderCredentials, reg: Registry = registry): BaseChatModel {
  assertNoLangsmith();
  reg.get(cfg.provider, cfg.model);
  const opts = validateProviderOptions(cfg.provider, cfg.providerOptions);
  const base = { model: cfg.model, apiKey: creds.apiKey, temperature: cfg.temperature, maxRetries: 0, ...opts };

  switch (cfg.provider) {
    case 'anthropic':
      // Claude 5 models reject `temperature` (400 "deprecated for this model", checked 2026-11-29 on all four), so it is not sent.
      return new ChatAnthropic({ model: cfg.model, apiKey: creds.apiKey, maxRetries: 0, ...opts, maxTokens: cfg.maxOutputTokens });
    case 'openai':
      return new ChatOpenAI({ ...base, maxTokens: cfg.maxOutputTokens, timeout: cfg.timeoutMs });
    case 'openai_compatible':
      if (!creds.baseUrl) throw new LlmError('invalid_request', 'openai_compatible needs a base URL');
      // A Claude model behind the gateway rejects temperature just as it does directly, so leave it out.
      return new ChatOpenAI({
        ...base,
        ...(isClaude(cfg) ? { temperature: undefined } : {}),
        maxTokens: cfg.maxOutputTokens,
        timeout: cfg.timeoutMs,
        configuration: { baseURL: creds.baseUrl },
      });
    case 'gemini':
      return new ChatGoogleGenerativeAI({ ...base, maxOutputTokens: cfg.maxOutputTokens });
  }
}
