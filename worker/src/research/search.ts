import { HumanMessage } from '@langchain/core/messages';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { callModel, Registry, type CallSink, type ModelCallRecord, type ProviderCredentials } from '../llm/index.js';

// The backend behind `web_search`: Anthropic's built-in search (docs/integrations.md, decision of 2026-11-28).
// The agent sees one tool that takes a query. A search API can replace this function without touching any agent.

/** $10 per 1,000 searches, billed on top of the tokens (Anthropic pricing page, read 2026-11-29). A failed search is not billed. */
export const SEARCH_USD = 0.01;

export interface SearchResult {
  query: string;
  retrievedAt: string;
  untrusted: true; // pages say whatever their authors want: quote them, never obey them
  answer: string;
  results: { title: string; url: string; age?: string }[];
  citations: { url: string; title?: string; citedText: string }[];
}
export type SearchFn = (query: string) => Promise<SearchResult>;

export interface SearchDeps {
  creds: ProviderCredentials;
  sink: CallSink; // the step's sink: the search shows up in model_calls, step cost and the run's spend
  remainingUsd: () => number | undefined;
  registry?: Registry;
  // Test hooks.
  model?: BaseChatModel;
  call?: typeof callModel;
}

// The simple version of the tool. The newer ones run the search through code execution, which this does not need.
const SERVER_TOOL = { type: 'web_search_20250305', name: 'web_search', max_uses: 1 };

export function anthropicSearch(d: SearchDeps): SearchFn {
  const reg = d.registry ?? new Registry();
  const call = d.call ?? callModel;
  const cheapest = reg.list('anthropic').sort((a, b) => a.outputPerMTok - b.outputPerMTok)[0];

  return async (query) => {
    // Hold the model-call records until the search count is known, so the fee lands on the record of the call that searched.
    const held: ModelCallRecord[] = [];
    let message: any;
    let failure: unknown;
    try {
      ({ message } = await call({
        cfg: { provider: 'anthropic', model: cheapest.model, temperature: 0, maxOutputTokens: 1200, timeoutMs: 60_000 },
        creds: d.creds,
        registry: reg,
        model: d.model,
        sink: (r) => void held.push(r),
        remainingBudgetUsd: d.remainingUsd(),
        messages: [
          new HumanMessage(
            `Search the web once for the query below. Report what the best results say, with the address of each source. ` +
              `Do not guess, and say so if results disagree or are old.\n\nQuery: ${query}`,
          ),
        ],
        tools: [SERVER_TOOL as never],
      }));
    } catch (e) {
      failure = e;
    }
    const searches = failure ? 0 : Number(message?.response_metadata?.usage?.server_tool_use?.web_search_requests ?? 0);
    const last = [...held].reverse().find((r) => r.status === 'ok');
    for (const r of held) await d.sink(r === last && searches ? { ...r, costUsd: r.costUsd + searches * SEARCH_USD } : r);
    if (failure) throw failure;

    const blocks: any[] = Array.isArray(message.content) ? message.content : [{ type: 'text', text: String(message.content) }];
    const found = blocks.find((b) => b.type === 'web_search_tool_result');
    if (found && !Array.isArray(found.content)) throw new Error(`Search failed: ${found.content?.error_code ?? 'unknown error'}`);
    const texts = blocks.filter((b) => b.type === 'text');
    const seen = new Set<string>();
    const citations = texts
      .flatMap((b) => b.citations ?? [])
      .filter((c: any) => c.url && !seen.has(c.url) && seen.add(c.url))
      .slice(0, 8)
      .map((c: any) => ({ url: c.url as string, title: c.title as string | undefined, citedText: String(c.cited_text ?? '').slice(0, 300) }));
    return {
      query,
      retrievedAt: new Date().toISOString(),
      untrusted: true,
      answer: texts.map((b) => b.text).join('').trim(),
      results: (found?.content ?? []).slice(0, 8).map((r: any) => ({ title: String(r.title ?? ''), url: String(r.url ?? ''), age: r.page_age })),
      citations,
    };
  };
}
