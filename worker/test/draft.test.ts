import { AIMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { draftAgent, TOOL_NOTES } from '../src/draft.js';
import type { ModelCallRecord } from '../src/llm/index.js';
import { TOOL_NAMES } from '../src/tools.js';

const job = { description: 'Writes five hooks for an approved idea', workspace: 'YouTube', takenNames: ['Scriptwriter'], model: 'anthropic/claude-sonnet-5.6' };
const good = { name: 'Hook Writer', purpose: 'Writes hooks.', systemPrompt: 'You write hooks.', allowedTools: ['memory_read', 'memory_read'], outputSchema: null, temperature: 0.7, maxOutputTokens: 2000 };

function setup(...answers: unknown[]) {
  const prompts: string[] = [], calls: ModelCallRecord[] = [];
  const raw = new AIMessage({ content: '', usage_metadata: { input_tokens: 1000, output_tokens: 100, total_tokens: 1100 } });
  const model: any = { withStructuredOutput: () => ({ invoke: async (m: { content: string }[]) => (prompts.push(m.map((x) => x.content).join('\n')), { raw, parsed: answers.shift() }) }) };
  const run = () => draftAgent(job, { recordModelCall: async (c) => void calls.push(c) }, { model, creds: { apiKey: 'k' }, log: () => {} });
  return { run, prompts, calls };
}

describe('draftAgent', () => {
  it('describes every built tool, and no other', () => expect(Object.keys(TOOL_NOTES).sort()).toEqual([...TOOL_NAMES].sort()));

  it('returns the settings, without repeated tools, and records the call without a run', async () => {
    const t = setup(good);
    expect(await t.run()).toEqual({ ...good, allowedTools: ['memory_read'] });
    expect(t.prompts[0]).toContain(job.description);
    expect(t.prompts[0]).toContain('Scriptwriter');
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).not.toHaveProperty('runId');
  });

  it('refuses a tool that does not exist, after one retry', async () => {
    const bad = { ...good, allowedTools: ['delete_everything'] };
    const t = setup(bad, bad);
    await expect(t.run()).rejects.toThrow(/did not match the schema/);
    expect(t.calls).toHaveLength(2);
  });
});
