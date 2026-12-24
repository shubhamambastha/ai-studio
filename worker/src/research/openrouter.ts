import { createHash } from 'node:crypto';
import { classify, LlmError, outputCeiling, priceUsd, reasoningLimit, redact, type CallSink, type ModelCallRecord, type ProviderCredentials } from '../llm/index.js';
import type { ModelEntry } from '../llm/registry.js';

// One direct call to OpenRouter for a research tool. Not through LangChain, which has no place for a server tool or a video.
const URL = 'https://openrouter.ai/api/v1/chat/completions';

export interface ToolCallDeps {
  creds: ProviderCredentials; // the OpenRouter key
  sink: CallSink; // the step's sink: the call shows up in model_calls, step cost and the run's spend
  remainingUsd: () => number | undefined;
  fetch?: typeof fetch; // test hook
}

export interface ToolCall {
  what: string; // for errors: "Search"
  entry: ModelEntry;
  prompt: string;
  content?: unknown; // the message content, when it is more than the prompt
  maxOutputTokens: number;
  timeoutMs: number;
  extra: object; // more request fields
  feeUsd?: (usage: any) => number; // on top of tokens. Used only when OpenRouter sends no cost
}

/** Records the call, failed or not, and returns the reply. No retry: a failure goes back to the agent as a tool error. */
export async function openrouterCall(d: ToolCallDeps, c: ToolCall): Promise<any> {
  const t0 = Date.now();
  const common = {
    provider: 'openrouter' as const, model: c.entry.model, attempt: 1, promptChars: c.prompt.length,
    promptHash: createHash('sha256').update(JSON.stringify([['human', c.prompt]])).digest('hex'),
  };
  let body: any;
  try {
    const res = await (d.fetch ?? fetch)(URL, {
      method: 'POST',
      signal: AbortSignal.timeout(c.timeoutMs),
      headers: { authorization: `Bearer ${d.creds.apiKey}`, 'content-type': 'application/json', 'x-title': 'AI Studio' },
      body: JSON.stringify({
        model: c.entry.model,
        max_tokens: outputCeiling(c.entry, c.maxOutputTokens),
        ...reasoningLimit(c.entry),
        messages: [{ role: 'user', content: c.content ?? c.prompt }],
        ...c.extra,
      }),
    });
    body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`${c.what} failed (${res.status}): ${body?.error?.message ?? res.statusText}`), { status: res.status });
  } catch (e) {
    const errorClass = classify(e);
    await d.sink({ ...common, inputTokens: 0, outputTokens: 0, costUsd: 0, latencyMs: Date.now() - t0, status: 'error', errorClass });
    throw new LlmError(errorClass, redact(e instanceof Error ? e.message : String(e), d.creds));
  }

  const u = body.usage ?? {};
  const inputTokens = u.prompt_tokens ?? 0, outputTokens = u.completion_tokens ?? 0;
  const record: ModelCallRecord = {
    ...common, inputTokens, outputTokens, latencyMs: Date.now() - t0, status: 'ok',
    // OpenRouter bills everything together in usage.cost. With your own provider key (BYOK) that leaves out what the provider
    // charges you, so it is added. Fall back to list prices if the cost is missing.
    costUsd: typeof u.cost === 'number' ? u.cost + (u.is_byok ? Number(u.cost_details?.upstream_inference_cost ?? 0) : 0) : priceUsd(c.entry, inputTokens, outputTokens) + (c.feeUsd?.(u) ?? 0),
  };
  await d.sink(record);
  return body;
}
