# Part 3: LLM layer (LangChain.js chat models behind a provider layer)

**Status:** in progress (2026-11-29). Code is in `worker/src/llm/`, and 27 unit tests pass with mocked models (`cd worker && npm test`). Steps 1 to 5 and 8 to 12, 14, and 15 are covered by those tests. Still open:
- **Steps 6, 7, 16:** need real provider keys. Run `npm run smoke` in `worker/` once they're set.
- **Step 13:** `callModel` hands one record per attempt to a `sink`. The sink is now wired to `InternalApi.recordModelCall` in part 4 (`worker/src/pipeline.ts`), which posts to `POST /internal/model-calls`. The endpoint itself waits for part 2. The "cost matches the dashboard" check waits for step 16.
- **Step 5, endpoint half:** the "no key in any response" test belongs to the API, once agent endpoints exist. The worker side (keys read only from env or `*_FILE`, redacted from errors and logs) is tested.
- **`models.json`:** prices were read from the three pricing pages on 2026-11-29. The pages don't list Anthropic API model IDs or most context sizes, so the IDs come from this project's model list and `contextTokens` is `null` where unknown. Check the IDs with the smoke test.
**Location:** `worker/src/llm/`. A library module used by the LangGraph worker, not a separate service.
**Features:** AG-06 and AG-07 (providers and model settings), AG-05 (tool allowlist), OB-03 (model calls), NF-03 (spend limits), NF-04 (untrusted input)
**Decision:** [ADR 0001](../adr/0001-langchain-with-langgraph.md)

![LangChain and LangGraph decision](../images/adr-stack.png)

## Purpose

One place where agent model settings become a model call. It uses LangChain.js chat models for Anthropic Claude, OpenAI, Google Gemini, and OpenAI-compatible endpoints. It also handles structured output, errors, usage and cost, and the budget guard.

## Scope

**In:** the provider layer, the model registry, credentials, chat model factories, tool binding, structured output, errors and retries, timeouts, usage and cost, the budget guard, redaction.
**Out:** the agent loop and graphs (part 4), the tools themselves (native TypeScript tools and skills), memory retrieval (part 4), embeddings (OpenAI text-embedding-3-small, 1536 dimensions, in part 4's retrieval step).

## Depends on

- Part 1: migrations `002`, `004`, and `005`.
- Part 2: internal endpoint `POST /internal/model-calls`.

## Verified versions (2026-11-28)

Checked against the npm registry and a scratch install:

| Package | Version |
|---|---|
| `@langchain/core` | 1.5.1 |
| `@langchain/langgraph` | 1.7.5 |
| `@langchain/langgraph-checkpoint-postgres` | 1.1.4 |
| `@langchain/anthropic` | 1.6.6 |
| `@langchain/openai` | 1.8.5 |
| `@langchain/google-genai` | 2.3.7 |

Checked APIs: `interrupt()` with `Command` resume, the `retryPolicy` option on `addNode`, `PostgresSaver.fromConnString` and `setup()`, `withStructuredOutput` and `bindTools` on all three chat models, and `usage_metadata` on responses. Pin exact versions in the lockfile, and rerun these checks after any upgrade.

## Interface

Settings from the agent registry (part 2, migration `004`):

```ts
type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openai_compatible';

interface AgentModelConfig {
  provider: ProviderId;
  model: string;               // must exist in models.json for this provider
  temperature: number;         // 0 to 1
  maxOutputTokens: number;
  timeoutMs: number;
  outputSchema?: ZodType;      // when set, the model must return this shape
  providerOptions?: Record<string, unknown>;  // validated per provider
}

// Returns the plain LangChain chat model. Retries are off, so every attempt is recorded.
function createChatModel(cfg: AgentModelConfig, creds: ProviderCredentials): BaseChatModel;

// The call path: budget guard, timeout, retries, tools or structured output, usage and cost.
// Use tools or outputSchema in one call, not both.
function callModel(opts: CallOptions): Promise<CallResult>;
function runWithTools(opts: CallOptions & { tools; maxTurns? }): Promise<ToolLoopResult>;
```

Usage comes back on each model response, and the worker records it through part 2's `POST /internal/model-calls`. Use the usage field of the installed `@langchain/core` version, and check its name before you write step 13.

## Configuration

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Anthropic |
| `OPENAI_API_KEY` | OpenAI |
| `GOOGLE_API_KEY` | Gemini |
| `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY` | OpenAI-compatible endpoint (optional) |

Keys are read by the backend only. They never appear in API responses or the frontend.

`worker/config/models.json` lists the allowed models per provider: model ID, input and output price per million tokens, and context size. Fill in prices from each provider's pricing page. Don't copy them from memory.

## Build steps

### Step 1: Install the packages

Install `@langchain/core` and the provider packages you use: `@langchain/anthropic`, `@langchain/openai`, and `@langchain/google-genai`. Check each package's current name.

**Done when:** the install succeeds and the lockfile is committed. `langsmith` may appear in the lockfile, but only as a dependency of `@langchain/core`. Step 2 makes sure tracing never runs.

### Step 2: Refuse LangSmith

At startup, check the environment. If `LANGSMITH_TRACING`, `LANGCHAIN_TRACING_V2`, or `LANGSMITH_API_KEY` is set to a true value, or set at all for the API key, exit with a clear error.

**Done when:** starting the worker with `LANGSMITH_TRACING=true` exits with the error, and starting it without the variables works.

### Step 3: Model registry

Load `models.json`. Reject any provider and model pair that isn't in it.

**Done when:** an unknown model throws before any network call.

### Step 4: Chat model factories

Write a factory per provider that builds the LangChain chat model from `AgentModelConfig`. No network calls happen at construction time.

**Done when:** a unit test builds each provider's model from a config and checks the settings it received.

### Step 5: Credentials

Load keys from the environment or secret files, in the backend only. Make sure no endpoint returns a key.

**Done when:** a test calls the agent endpoints and finds no key-like values in any response.

### Step 6: Anthropic call

One plain call with no tools. Record the text.

**Done when:** a short prompt returns text.

### Step 7: OpenAI and Gemini calls

Same test for OpenAI and Gemini.

**Done when:** each provider returns text for the same prompt.

### Step 8: Tool calls

Bind LangChain tool definitions to the model. Parse the tool calls, run the tool, and return the result to the model.

**Done when:** a test tool that returns a fixed string completes a round trip on each provider you use.

### Step 9: Structured output

When `outputSchema` is set, use the model's structured output method with the Zod schema. If the output doesn't match, retry once with the validation error, then fail the step cleanly.

**Done when:** a schema test returns a valid object, and a forced invalid answer fails the step without crashing the worker.

### Step 10: Provider options

Validate `providerOptions` against a per-provider allowlist. Reject unknown keys before the call is made.

**Done when:** an unknown provider option is rejected before any network request.

### Step 11: Errors and retries

Classify errors: rate limit, overloaded, timeout, auth, invalid request, other. Retry rate limits, overload, and transient 5xx responses with exponential backoff and jitter, up to 3 attempts. Never retry auth or invalid-request errors.

**Done when:** a test covers each class and checks the retry count.

### Step 12: Timeouts

Apply `timeoutMs` to every call.

**Done when:** a call that exceeds the timeout fails with a timeout error and doesn't hang.

### Step 13: Usage and cost

Read the usage from each response. Compute the cost from the registry prices. Send one `model_calls` record per attempt through the internal endpoint.

**Done when:** a run's `model_calls` rows show tokens and a cost that matches the price table.

### Step 14: Budget guard

Before each call, estimate the worst case: input tokens plus `maxOutputTokens`, priced from the registry. Refuse the call if it would exceed the remaining budget.

**Done when:** a call with a tiny budget is refused before any network request.

### Step 15: Redaction

Log the provider, model, token counts, latency, and error class. Store prompts only as a hash and a size. Never log prompt bodies, outputs, or keys.

**Done when:** searching the logs and the database for the API key finds nothing.

### Step 16: Smoke test

A script that sends one tiny prompt to each configured provider.

**Done when:** each configured provider answers, and the recorded cost matches the provider dashboard.

## Verification

- Unit tests with mocked HTTP for the error, retry, and timeout paths.
- The smoke test, run by hand.
- Compare costs against each provider's dashboard once.

## Risks and open questions

- Tool-calling and structured-output quality differ between models. Keep a few saved examples per agent, so you can compare models before you switch (see [FLOWS.md](../FLOWS.md), "Create or edit an agent").
- Prices change. Update `models.json` when they do.
- LangChain packages change often. Pin the versions, and rerun the steps 6 to 9 tests after each upgrade.
- Some OpenAI-compatible endpoints handle tools and structured output differently. Test each one before use.

## Done when

- Steps 1 to 16 pass.
- The same agent configuration runs on each provider with only the provider and model changed, and every call is recorded with tokens and cost.
