# OpenRouter: the gateway for model calls

Every agent's model call goes through [OpenRouter](https://openrouter.ai), which puts one OpenAI-style endpoint in front of Anthropic, OpenAI, Google, xAI, DeepSeek and others, with one key and one bill. The worker reaches it through the `openrouter` provider at `https://openrouter.ai/api/v1`.

## Setup

1. Create a key at <https://openrouter.ai/settings/keys>, buy some credit, and set a credit limit on the key.
2. In `.env`, set `OPENROUTER_API_KEY` to that key.
3. `docker compose run --rm migrate` (applies `012_openrouter.sql`), then `docker compose up -d worker api`.
4. Run `cd worker && npm run smoke`. It makes one tiny call per configured provider and prints its cost.

## Picking the model

The **Model** box at the bottom left of the sidebar sets the model every agent uses. **Each agent's own** (the default) leaves every agent on the model in its own settings. A run keeps the model it started with: a change applies to runs started afterwards. Each change is written to the audit log (`model.active_changed`).

The box lists the `openrouter` rows of `worker/config/models.json`. To offer another model, add a row with its OpenRouter id and prices from <https://openrouter.ai/api/v1/models>. A model not in that file is refused before any call leaves the worker. Pick models whose `supported_parameters` include `tools` and `structured_outputs`: agents need both.

Under the box: what model calls have cost today and this month (in your browser's time zone), and their tokens, from `model_calls`. With no model picked, it also shows the model of the last successful call.

## Upgrading from OmniRoute

Migration `012_openrouter.sql` moves agents on the old `openai_compatible` provider to `openrouter`, and rewrites their model ids to OpenRouter's (`anthropic/claude-opus-5-5` becomes `anthropic/claude-opus-5.5`, `gemini/...` becomes `google/...`). It does the same in the agent snapshots of existing runs, so a run waiting for approval can resume. Remove `OPENAI_COMPAT_BASE_URL` and `OPENAI_COMPAT_API_KEY` from `.env`.

## Web search

`web_search` uses OpenRouter's `openrouter:web_search` server tool, pinned to the Exa engine: one search with up to 8 results, read by the cheapest `openrouter` model in `models.json`. Exa costs $0.007 a search (up to 10 results) plus the tokens of the results. The cost recorded in `model_calls` is OpenRouter's own `usage.cost` for the call, search included, so it shows in the sidebar's totals and the run's spend. Sources come back as `url_citation` annotations and reach the agent as untrusted content. The worker calls OpenRouter's Chat Completions endpoint directly for this, not through LangChain, which would switch to the Responses API for a server tool and drop the citations.

## Watching YouTube videos

`video_watch` sends a public YouTube address to `google/gemini-4-hydrogen`, pinned to Google AI Studio, the only host that takes YouTube addresses. It returns notes on the hook, structure, key points, delivery and gaps. The model is set in `worker/src/research/watch.ts`, not in `models.json`, so it isn't offered in the sidebar and the picked model doesn't change it.

Google counts about 100 tokens a second at low resolution and 300 at high, so 10 minutes costs roughly $0.09 to $0.27. Videos over 60 minutes are refused, and so is one that could take more than half of what the run has left. The agent then works from the title and description.

If your OpenRouter account uses your own provider key (BYOK), OpenRouter reports a cost of 0 and the provider bills you directly. For `video_watch` and `web_search`, the provider's charge is added to the recorded cost.

## What does not go through it

- `web_fetch` and `youtube_read` are not model calls.
- Agents you set to `anthropic`, `openai` or `gemini` call those providers directly with their own keys, unless a model is picked in the sidebar.

## Things to watch

- **Cost.** The worker prices each call from `models.json`, not from OpenRouter's bill. They match at list price; prompt caching or a provider with a different price makes the recorded cost a little off. DeepSeek and GLM are served by many hosts at different prices, so theirs are approximate. Check the totals against <https://openrouter.ai/activity> once in a while, and update the prices in `models.json` when OpenRouter's change.
- **Claude through OpenRouter** gets the same treatment as Claude called directly (`isClaude` in `worker/src/llm/types.ts`): no `temperature`, and structured output by JSON schema instead of a forced tool call.
- **Models that reason first.** Claude Opus 5.6, Claude Sonnet 5.6, Gemini 4 Neon, GLM-5.3 and DeepSeek V4.1 Flash 1214 can reason before they answer, and the reasoning counts against the output limit. Each agent's `maxOutputTokens` is sized for the answer alone, so these rows carry `reasoningTokens` in `models.json`: every call gets that much extra room, and OpenRouter is asked to keep the reasoning within it. The run budget's worst case counts the extra room. Without it, a structured answer was cut off and the run failed. A structured answer cut off at the limit is recorded at the full limit, since the call was billed but the SDK drops its usage.
- **Provider options.** When a model is picked in the sidebar, agents' own provider options are not sent, since they may belong to another provider.
