# ADR 0001: LangChain.js for model integrations, LangGraph.js for orchestration, no LangSmith

**Status:** Accepted
**Date:** 2026-11-28

![LangChain and LangGraph decision](../images/adr-stack.png)

## Context

The original plan used LangGraph.js for orchestration and our own adapters for model calls. The project now needs Claude, OpenAI, and Gemini, structured output, tool definitions, document loading, and retrieval. It also needs to see what agents did, without a hosted tracing service.

## Decision

1. **LangGraph.js is the runtime** for agents and workflows. It handles execution, state, checkpoints, retries, approval gates, pause and resume, and streaming.
2. **LangChain.js is used selectively.** It provides chat model integrations, tool definitions, structured output parsing, document loaders, text splitters, embeddings, and retrieval helpers. Where a native TypeScript implementation is simpler or more reliable, use that instead.
3. **Native provider SDKs are allowed** where they offer something LangChain doesn't expose well, such as provider-specific caching.
4. **A thin provider layer of our own** sits in front of LangChain. It maps each agent's provider, model, temperature, output limits, output schema, and provider options to a chat model instance. Credentials come only from backend secret storage.
5. **LangSmith is not used.** No LangSmith packages, API keys, tracing settings, or hosted services.
6. **Observability is application-owned,** in PostgreSQL, with structured logs and optional OpenTelemetry export.
7. **LLM API costs are tracked by the application,** using our own price table. They are tracked separately from framework costs.

## Rules that enforce the decision

- **Dependencies:** LangSmith tracing and hosted services are not used. `@langchain/core` depends on the open-source `langsmith` client library, so that package appears in the lockfile as a transitive dependency. Accept it, keep tracing disabled, and never configure a LangSmith key. Don't add `@langchain/community` without a specific need, and record that need.
- **Environment:** `LANGSMITH_TRACING`, `LANGCHAIN_TRACING_V2`, and `LANGSMITH_API_KEY` must be unset or false. The worker checks this at startup and refuses to start otherwise.
- **Logs and storage:** logs never contain API keys, passwords, or full prompts. By default, prompts are stored only as a hash and a size. Storing full prompts needs an explicit per-run setting, and it is off by default.

## Consequences

- **Positive:** one interface for three providers, less adapter code, and retrieval and loaders available when needed. No vendor tracing service.
- **Negative:** LangChain's APIs change often, so versions must be pinned and regression-tested after each upgrade. There are more packages to keep current. Debugging depends on our own observability screens.
- **Neutral:** skill tools may be LangChain tools, but skills don't have to be written for LangChain.

## Confirmed (2026-11-28)

- Package versions and APIs verified: `@langchain/core` 1.5.1, `@langchain/langgraph` 1.7.5, `@langchain/langgraph-checkpoint-postgres` 1.1.4, `@langchain/anthropic` 1.6.6, `@langchain/openai` 1.8.5, `@langchain/google-genai` 2.3.7.
- Embeddings: OpenAI `text-embedding-3-small`, 1536 dimensions.
- OpenTelemetry: disabled at first, with an OTLP-compatible design.
- `external_actions` is kept, with idempotency and approval tracking.
- `ANTHROPIC_API_KEY` is used alongside the OpenAI and Google keys.
- Per-agent model settings, budgets, retries, and cancellation are verified by the tests in parts 3 and 4.
- External side effects require configurable approval and audit logging.
- LangSmith is excluded.
- Database migrations and workflow regression tests run before any production deployment.

## Related

- [ai-studio-plan.md](../../ai-studio-plan.md), "Decision 2026-11-28"
- [build/03-llm-api-worker.md](../build/03-llm-api-worker.md)
- [build/04-langgraph-worker.md](../build/04-langgraph-worker.md)
