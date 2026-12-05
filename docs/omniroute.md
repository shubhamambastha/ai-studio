# OmniRoute: the gateway for model calls

Every agent's model call goes through your own [OmniRoute](https://github.com/diegosouzapw/OmniRoute), an open-source gateway that puts one OpenAI-style endpoint (`/v1`) in front of many providers. AI Studio does not run or manage it: you run OmniRoute yourself, keep the provider keys in its dashboard, and give the worker an address and an API key. The worker reaches it through the `openai_compatible` provider.

## Setup

1. In your OmniRoute dashboard, connect your providers and create an API key.
2. In `.env`, set `OPENAI_COMPAT_API_KEY` to that key and `OPENAI_COMPAT_BASE_URL` to the gateway's `/v1` address. The worker runs in a container, so `localhost` will not work: use the host's address, or `http://host.docker.internal:20128/v1` if OmniRoute runs on the same machine.
3. `docker compose up -d worker api`.
4. Check the model ids: `curl -H "Authorization: Bearer $OPENAI_COMPAT_API_KEY" <base url>/models`. The rows in `worker/config/models.json` with provider `openai_compatible` use `<provider>/<model>` ids (for example `anthropic/claude-opus-5-5`). If your gateway names a model differently, edit that row. A call for a model not in the file is refused before it leaves the worker.
5. Run `cd worker && npm run smoke`. It makes one tiny call per configured provider.

Seeding only inserts agents that do not exist. Agents already in your database keep their old provider: change them in the agent settings (provider `openai_compatible`, model `anthropic/<model>`).

## What does not go through it

- **`web_search`** uses Anthropic's own server-side search tool, which an OpenAI-style gateway cannot run. It keeps using `ANTHROPIC_API_KEY` directly, so it still needs that key. `web_fetch` and `youtube_read` are not model calls.
- Agents you set to `anthropic`, `openai` or `gemini` still call those providers directly with their own keys.

## Rules that apply to Claude behind the gateway

Claude 5 models reject `temperature` and a forced tool choice. The worker handles both for any model id that starts with `claude` or `<provider>/claude` (`isClaude` in `worker/src/llm/types.ts`): it omits `temperature`, and asks for structured output with a JSON schema instead of a forced tool call.

## Things to watch

- **Cost.** The worker prices each call from `models.json`, using the model it asked for. If OmniRoute falls back to a different model, the recorded cost is wrong. For budgeted pipelines, pin a model or a combo that only holds equally priced models.
- **Retries.** The worker retries a failed call (up to its own limit) and OmniRoute falls back on its own. A single failure can cost more attempts than before.
- **Prompt compression.** OmniRoute can compress prompts in transit. Leave it off for agents that must return a strict schema, or check the output of a test run first.
- **Structured output through the gateway is unproven.** The JSON-schema path is the one Claude 5 accepts directly, but whether OmniRoute translates it for Anthropic has not been tested here. Run one agent with an output schema (for example the Idea Researcher) after setup.
