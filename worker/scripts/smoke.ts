// Step 16: send one tiny prompt to each provider that has credentials.
//   npm run smoke
// Compare the printed cost with the provider dashboard once.
import { HumanMessage } from '@langchain/core/messages';
import { assertNoLangsmith, callModel, loadCredentials, Registry, type ProviderId } from '../src/llm/index.js';
import { configuredProviders } from '../src/llm/credentials.js';

try {
  assertNoLangsmith();
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

const reg = new Registry();
const providers = configuredProviders();
if (!providers.length) {
  console.log('No provider keys set (ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_API_KEY, OPENROUTER_API_KEY). Nothing to test.');
  process.exit(0);
}

let failed = false;
for (const provider of providers as ProviderId[]) {
  const cheapest = reg.list(provider).sort((a, b) => a.outputPerMTok - b.outputPerMTok)[0];
  try {
    const r = await callModel({
      cfg: { provider, model: cheapest.model, temperature: 0, maxOutputTokens: 20, timeoutMs: 30_000 },
      creds: loadCredentials(provider),
      messages: [new HumanMessage('Reply with the single word: pong')],
      registry: reg,
      log: () => {},
    });
    console.log(`ok   ${provider}/${cheapest.model}: "${String(r.message.content).trim()}" in=${r.inputTokens} out=${r.outputTokens} cost=$${r.costUsd.toFixed(6)}`);
  } catch (e) {
    failed = true;
    console.log(`FAIL ${provider}/${cheapest.model}: ${(e as Error).name} ${(e as Error).message}`);
  }
}
process.exit(failed ? 1 : 0);
