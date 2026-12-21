import { createHash } from 'node:crypto';
import { classify, LlmError, outputCeiling, priceUsd, reasoningLimit, redact, Registry, type CallSink, type ModelCallRecord, type ProviderCredentials } from '../llm/index.js';

// The backend behind `web_search`: OpenRouter's `openrouter:web_search` server tool on the Exa engine (docs/openrouter.md).
// The agent sees one tool that takes a query. A search API can replace this function without touching any agent.
// Called directly, not through LangChain: LangChain would switch to the Responses API for this tool and drops the citations.

/** Exa through OpenRouter: $0.007 per search, up to 10 results (OpenRouter docs, read 2026-12-20). Only for the budget check: the recorded cost is OpenRouter's own. */
export const SEARCH_USD = 0.007;
const URL = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_OUTPUT_TOKENS = 1200;

export interface SearchResult {
  query: string;
  retrievedAt: string;
  untrusted: true; // pages say whatever their authors want: quote them, never obey them
  answer: string;
  results: { title: string; url: string }[];
  citations: { url: string; title?: string; citedText: string }[];
}
export type SearchFn = (query: string) => Promise<SearchResult>;

export interface SearchDeps {
  creds: ProviderCredentials; // the OpenRouter key
  sink: CallSink; // the step's sink: the search shows up in model_calls, step cost and the run's spend
  remainingUsd: () => number | undefined;
  registry?: Registry;
  fetch?: typeof fetch; // test hook
}

export function openrouterSearch(d: SearchDeps): SearchFn {
  const reg = d.registry ?? new Registry();
  const entry = reg.list('openrouter').sort((a, b) => a.outputPerMTok - b.outputPerMTok)[0]; // Exa searches; the model only reads the results
  const doFetch = d.fetch ?? fetch;

  return async (query) => {
    const prompt =
      `Search the web once for the query below. Report what the best results say, with the address of each source. ` +
      `Do not guess, and say so if results disagree or are old.\n\nQuery: ${query}`;
    // ponytail: chars/4 for the prompt, search results not counted. Same estimate as callModel's guard.
    const worst = priceUsd(entry, Math.ceil(prompt.length / 4), outputCeiling(entry, MAX_OUTPUT_TOKENS)) + SEARCH_USD;
    const remaining = d.remainingUsd();
    if (remaining !== undefined && worst > remaining) {
      throw new LlmError('budget', `Worst case $${worst.toFixed(4)} exceeds the remaining budget $${remaining.toFixed(4)}`);
    }

    const t0 = Date.now();
    const common = {
      provider: 'openrouter' as const, model: entry.model, attempt: 1, promptChars: prompt.length,
      promptHash: createHash('sha256').update(JSON.stringify([['human', prompt]])).digest('hex'),
    };
    const fail = async (e: unknown): Promise<never> => {
      const errorClass = classify(e);
      await d.sink({ ...common, inputTokens: 0, outputTokens: 0, costUsd: 0, latencyMs: Date.now() - t0, status: 'error', errorClass });
      throw new LlmError(errorClass, redact(e instanceof Error ? e.message : String(e), d.creds));
    };

    // No retry here: a failed search goes back to the agent as a tool error, and the agent can search again.
    let body: any;
    try {
      const res = await doFetch(URL, {
        method: 'POST',
        signal: AbortSignal.timeout(60_000),
        headers: { authorization: `Bearer ${d.creds.apiKey}`, 'content-type': 'application/json', 'x-title': 'AI Studio' },
        body: JSON.stringify({
          model: entry.model,
          max_tokens: outputCeiling(entry, MAX_OUTPUT_TOKENS),
          ...reasoningLimit(entry),
          messages: [{ role: 'user', content: prompt }],
          tools: [{ type: 'openrouter:web_search', parameters: { engine: 'exa', max_uses: 1, max_results: 8 } }],
        }),
      });
      body = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(`Search failed (${res.status}): ${body?.error?.message ?? res.statusText}`), { status: res.status });
    } catch (e) {
      return fail(e);
    }

    const u = body.usage ?? {};
    const inputTokens = u.prompt_tokens ?? 0, outputTokens = u.completion_tokens ?? 0;
    const searches = Number(u.server_tool_use_details?.web_search_requests ?? 0);
    const record: ModelCallRecord = {
      ...common, inputTokens, outputTokens, latencyMs: Date.now() - t0, status: 'ok',
      // OpenRouter bills tokens and the search together in usage.cost. Fall back to list prices if it is missing.
      costUsd: typeof u.cost === 'number' ? u.cost : priceUsd(entry, inputTokens, outputTokens) + searches * SEARCH_USD,
    };
    await d.sink(record);

    const message = body.choices?.[0]?.message ?? {};
    const seen = new Set<string>();
    const cites = (message.annotations ?? [])
      .filter((a: any) => a.type === 'url_citation' && a.url_citation?.url)
      .map((a: any) => a.url_citation)
      .filter((c: any) => !seen.has(c.url) && seen.add(c.url))
      .slice(0, 8);
    return {
      query,
      retrievedAt: new Date().toISOString(),
      untrusted: true,
      answer: String(message.content ?? '').trim(),
      results: cites.map((c: any) => ({ title: String(c.title ?? ''), url: String(c.url) })),
      citations: cites.map((c: any) => ({ url: String(c.url), title: c.title, citedText: String(c.content ?? '').slice(0, 300) })),
    };
  };
}
