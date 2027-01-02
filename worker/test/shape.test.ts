import { HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { expect, it } from 'vitest';
import { runAgent } from '../src/agent.js';

it('tells an agent the limits of its answer before it starts, in one system message', async () => {
  const seen: BaseMessage[][] = [];
  const call = (async (o: { messages: BaseMessage[] }) => (seen.push(o.messages), { parsed: {}, costUsd: 0 })) as never;
  const deps = { tools: [], creds: { apiKey: 'k' }, sink: () => {}, onToolCall: () => {}, checkCancel: async () => {}, call } as never;
  const cfg = { name: 'A', provider: 'openrouter', model: 'm', maxOutputTokens: 10, systemPrompt: 's' };
  await runAgent({ ...cfg, outputSchema: 'ideas' } as never, deps, [new SystemMessage('own prompt'), new HumanMessage('go')]);
  expect(seen[0].map((m) => m.type)).toEqual(['system', 'human']);
  expect(String(seen[0][0].content)).toMatch(/^own prompt[\s\S]*"minItems":5,"maxItems":8/);
});
