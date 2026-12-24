import { LlmError, outputCeiling, priceUsd, Registry } from '../llm/index.js';
import { openrouterCall, type ToolCallDeps } from './openrouter.js';

// The backend behind `web_search`: OpenRouter's `openrouter:web_search` server tool on the Exa engine (docs/openrouter.md).
// The agent sees one tool that takes a query. A search API can replace this function without touching any agent.
// Called directly, not through LangChain: LangChain would switch to the Responses API for this tool and drops the citations.

/** Exa through OpenRouter: $0.007 per search, up to 10 results (OpenRouter docs, read 2026-12-20). Only for the budget check: the recorded cost is OpenRouter's own. */
export const SEARCH_USD = 0.007;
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

export interface SearchDeps extends ToolCallDeps {
  registry?: Registry;
}

export function openrouterSearch(d: SearchDeps): SearchFn {
  const reg = d.registry ?? new Registry();
  const entry = reg.list('openrouter').sort((a, b) => a.outputPerMTok - b.outputPerMTok)[0]; // Exa searches; the model only reads the results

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

    // The agent can search again after a failure.
    const body = await openrouterCall(d, {
      what: 'Search', entry, prompt, maxOutputTokens: MAX_OUTPUT_TOKENS, timeoutMs: 60_000,
      extra: { tools: [{ type: 'openrouter:web_search', parameters: { engine: 'exa', max_uses: 1, max_results: 8 } }] },
      feeUsd: (u) => Number(u.server_tool_use_details?.web_search_requests ?? 0) * SEARCH_USD,
    });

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
