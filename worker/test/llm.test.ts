import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  assertNoLangsmith, callModel, classify, createChatModel, isClaude, loadCredentials, LlmError, priceUsd, Registry, runWithTools,
  type AgentModelConfig, type ModelCallRecord,
} from '../src/llm/index.js';

const KEY = 'sk-test-SECRET-1234567890';
const creds = { apiKey: KEY };
const cfg: AgentModelConfig = { provider: 'anthropic', model: 'claude-sonnet-5-5', temperature: 0.2, maxOutputTokens: 1000, timeoutMs: 1000 };
const reg = new Registry();
const sleep = async () => {};
const ai = (text: string, inTok = 1000, outTok = 500) =>
  new AIMessage({ content: text, usage_metadata: { input_tokens: inTok, output_tokens: outTok, total_tokens: inTok + outTok } });
const httpErr = (status: number) => Object.assign(new Error(`HTTP ${status} for key ${KEY}`), { status });

type Step = AIMessage | Error | 'hang' | { raw: AIMessage; parsed: unknown };

/** A scripted stand-in for a LangChain chat model. Counts requests, so "no network" is checkable. */
class FakeModel {
  calls = 0;
  seen: BaseMessage[][] = [];
  constructor(private script: Step[]) {}
  invoke(messages: BaseMessage[]) {
    this.calls++;
    this.seen.push([...messages]); // copy: runWithTools keeps appending to its own array
    const s = this.script.shift()!;
    if (s === 'hang') return new Promise(() => {}); // ignores the abort signal, to prove the timeout still fires
    return s instanceof Error ? Promise.reject(s) : Promise.resolve(s);
  }
  bindTools() { return this; }
  withStructuredOutput() { return this; }
}

function run(script: Step[], over: Partial<Parameters<typeof callModel>[0]> = {}) {
  const model = new FakeModel(script);
  const records: ModelCallRecord[] = [];
  const logs: string[] = [];
  const p = callModel({
    cfg, creds, messages: [new HumanMessage('secret prompt body')], registry: reg, sleep, log: (l) => logs.push(l),
    sink: (r) => void records.push(r), model: model as never, ...over,
  });
  return { model, records, logs, p };
}

describe('step 2: LangSmith guard', () => {
  it('refuses tracing flags and any API key, allows a clean env', () => {
    expect(() => assertNoLangsmith({ LANGSMITH_TRACING: 'true' })).toThrow(/LangSmith/);
    expect(() => assertNoLangsmith({ LANGCHAIN_TRACING_V2: '1' })).toThrow();
    expect(() => assertNoLangsmith({ LANGSMITH_API_KEY: '' })).toThrow(); // set at all
    expect(() => assertNoLangsmith({ LANGSMITH_TRACING: 'false' })).not.toThrow();
    expect(() => assertNoLangsmith({})).not.toThrow();
  });
  it('exits the process with the error', () => {
    const run = (env: Record<string, string>) =>
      spawnSync('npx', ['tsx', 'scripts/smoke.ts'], { env: { PATH: process.env.PATH!, ...env }, encoding: 'utf8' });
    const bad = run({ LANGSMITH_TRACING: 'true' });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/LangSmith is not allowed/);
    const clean = run({});
    expect(clean.stderr).not.toMatch(/LangSmith/);
  }, 30_000);
});

describe('step 3: registry', () => {
  it('rejects an unknown model before any request', async () => {
    const { model, p } = run([ai('x')], { cfg: { ...cfg, model: 'not-a-model' } });
    await expect(p).rejects.toThrow(/not allowed/);
    expect(model.calls).toBe(0);
  });
  it('rejects a model listed under another provider', () => {
    expect(() => reg.get('openai', 'claude-sonnet-5-5')).toThrow(LlmError);
  });
});

describe('step 4: factories', () => {
  it('builds each provider with the settings it was given, and makes no request', () => {
    const base = { temperature: 0.3, maxOutputTokens: 777, timeoutMs: 4000 };
    const a: any = createChatModel({ ...base, provider: 'anthropic', model: 'claude-haiku-5-5' }, creds);
    expect([a.model, a.temperature, a.maxTokens]).toEqual(['claude-haiku-5-5', undefined, 777]); // Claude 5 rejects temperature
    const o: any = createChatModel({ ...base, provider: 'openai', model: 'gpt-5.4' }, creds);
    expect([o.model, o.temperature, o.maxTokens, o.timeout]).toEqual(['gpt-5.4', 0.3, 777, 4000]);
    const g: any = createChatModel({ ...base, provider: 'gemini', model: 'gemini-3.1-flash-lite' }, creds);
    expect([g.model, g.temperature, g.maxOutputTokens]).toEqual(['gemini-3.1-flash-lite', 0.3, 777]);
  });
  it('openrouter needs a listed model, sends Claude without temperature, and points at OpenRouter', () => {
    expect(() => createChatModel({ ...cfg, provider: 'openrouter', model: 'gpt-5.4' }, creds)).toThrow(/not allowed/);
    const base = { ...cfg, provider: 'openrouter' as const, temperature: 0.3 };
    const c: any = createChatModel({ ...base, model: 'anthropic/claude-opus-5.6' }, creds);
    const o: any = createChatModel({ ...base, model: 'openai/gpt-6.2-sol' }, creds);
    expect([c.temperature, o.temperature]).toEqual([undefined, 0.3]);
    expect(o.clientConfig.baseURL).toBe('https://openrouter.ai/api/v1');
    // A model that reasons first gets its reasoning room on top, with OpenRouter asked to stay within it.
    const d: any = createChatModel({ ...base, model: 'deepseek/deepseek-v4.1-flash-1214' }, creds);
    expect([d.maxTokens, d.modelKwargs]).toEqual([1000 + 8000, { reasoning: { max_tokens: 8000 } }]);
    expect([o.maxTokens, o.modelKwargs]).toEqual([1000, {}]);
    expect(isClaude({ provider: 'openrouter', model: 'anthropic/claude-opus-5.6' })).toBe(true);
    expect(isClaude({ provider: 'openrouter', model: 'openai/gpt-6.2-sol' })).toBe(false);
  });
});

describe('step 5: credentials', () => {
  it('reads env or a secret file, and fails with auth when missing', () => {
    expect(loadCredentials('openai', { OPENAI_API_KEY: ' k1 ' }).apiKey).toBe('k1');
    const f = join(mkdtempSync(join(tmpdir(), 'sec-')), 'key');
    writeFileSync(f, 'from-file\n');
    expect(loadCredentials('gemini', { GOOGLE_API_KEY_FILE: f }).apiKey).toBe('from-file');
    expect(() => loadCredentials('anthropic', {})).toThrow(LlmError);
    expect(loadCredentials('openrouter', { OPENROUTER_API_KEY: 'sk-or-1' }).apiKey).toBe('sk-or-1');
  });
});

describe('step 10: provider options', () => {
  it('rejects an unknown option before any request', async () => {
    const { model, p } = run([ai('x')], { cfg: { ...cfg, providerOptions: { seed: 1 } } });
    await expect(p).rejects.toThrow(/providerOptions/);
    expect(model.calls).toBe(0);
  });
  it('accepts an allowed option', () => {
    expect(() => createChatModel({ ...cfg, providerOptions: { topP: 0.9 } }, creds)).not.toThrow();
  });
});

describe('step 11: errors and retries', () => {
  it('classifies each class', () => {
    expect(classify(httpErr(429))).toBe('rate_limit');
    expect(classify(httpErr(529))).toBe('overloaded');
    expect(classify(httpErr(503))).toBe('overloaded');
    expect(classify(httpErr(500))).toBe('server_error');
    expect(classify(httpErr(401))).toBe('auth');
    expect(classify(httpErr(400))).toBe('invalid_request');
    expect(classify(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe('timeout');
    expect(classify(new Error('boom'))).toBe('other');
  });
  for (const [status, cls] of [[429, 'rate_limit'], [529, 'overloaded'], [502, 'server_error']] as const) {
    it(`retries ${cls} up to 3 attempts, then gives up`, async () => {
      const { model, records, p } = run([httpErr(status), httpErr(status), httpErr(status), ai('never')]);
      await expect(p).rejects.toMatchObject({ errorClass: cls });
      expect(model.calls).toBe(3);
      expect(records.map((r) => [r.attempt, r.status, r.errorClass])).toEqual([[1, 'error', cls], [2, 'error', cls], [3, 'error', cls]]);
    });
  }
  it('recovers when a retry succeeds, one record per attempt', async () => {
    const { model, records, p } = run([httpErr(429), ai('ok')]);
    expect((await p).message.content).toBe('ok');
    expect(model.calls).toBe(2);
    expect(records.map((r) => r.status)).toEqual(['error', 'ok']);
  });
  for (const status of [401, 400]) {
    it(`never retries ${status}`, async () => {
      const { model, p } = run([httpErr(status), ai('never')]);
      await expect(p).rejects.toBeInstanceOf(LlmError);
      expect(model.calls).toBe(1);
    });
  }
});

describe('step 12: timeouts', () => {
  it('fails a hung call with a timeout error, without retrying', async () => {
    const t0 = Date.now();
    const { model, p } = run(['hang', ai('never')], { cfg: { ...cfg, timeoutMs: 50 } });
    await expect(p).rejects.toMatchObject({ errorClass: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(model.calls).toBe(1);
  });
});

describe('step 13: usage and cost', () => {
  it('prices tokens from the registry', async () => {
    const { records, p } = run([ai('hi', 1000, 500)]);
    const r = await p;
    expect(r.costUsd).toBeCloseTo((1000 * 2 + 500 * 10) / 1e6, 10); // sonnet-5-5: $2 in, $10 out per MTok
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ inputTokens: 1000, outputTokens: 500, status: 'ok', attempt: 1 });
    expect(records[0].costUsd).toBeCloseTo(r.costUsd, 10);
  });
  it('uses the long-prompt price tier where the registry has one', () => {
    const haiku = reg.get('anthropic', 'claude-haiku-5-5');
    expect(priceUsd(haiku, 100_000, 1000)).toBeCloseTo((100_000 * 0.1 + 1000 * 0.5) / 1e6, 10);
    expect(priceUsd(haiku, 100_001, 1000)).toBeCloseTo((100_001 * 0.5 + 1000 * 2.5) / 1e6, 10);
  });
});

describe('step 14: budget guard', () => {
  it('refuses a call that cannot fit, before any request or record', async () => {
    const { model, records, p } = run([ai('x')], { remainingBudgetUsd: 0.0001 }); // worst case is ~$0.01
    await expect(p).rejects.toMatchObject({ errorClass: 'budget' });
    expect(model.calls).toBe(0);
    expect(records).toHaveLength(0);
  });
  it('allows a call that fits', async () => {
    await expect(run([ai('x')], { remainingBudgetUsd: 1 }).p).resolves.toBeDefined();
  });
});

describe('step 15: redaction', () => {
  it('keeps keys and prompt text out of logs, records and thrown errors', async () => {
    const { records, logs, p } = run([httpErr(401)]);
    const err = await p.catch((e) => e);
    const everything = JSON.stringify([records, logs, err.message]);
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain('secret prompt body');
    expect(records[0].promptHash).toMatch(/^[0-9a-f]{64}$/);
    expect(records[0].promptChars).toBe('secret prompt body'.length);
  });
});

describe('step 9: structured output', () => {
  const schema = z.object({ title: z.string(), n: z.number() });
  const sc = { ...cfg, outputSchema: schema };
  const reply = (parsed: unknown) => ({ raw: ai('', 100, 50), parsed });

  it('returns a valid object', async () => {
    const r = await run([reply({ title: 'a', n: 1 })], { cfg: sc }).p;
    expect(r.parsed).toEqual({ title: 'a', n: 1 });
  });
  it('retries once with the validation error', async () => {
    const { model, records, p } = run([reply({ title: 'a' }), reply({ title: 'a', n: 2 })], { cfg: sc });
    expect((await p).parsed).toEqual({ title: 'a', n: 2 });
    expect(model.calls).toBe(2);
    expect(String(model.seen[1].at(-1)!.content)).toMatch(/did not match the required schema/);
    expect(records.map((r) => r.attempt)).toEqual([1, 2]);
  });
  it('fails cleanly, without throwing anything but LlmError, after a second bad answer', async () => {
    const { model, p } = run([reply(null), reply({ nope: true }), reply({ title: 'x', n: 1 })], { cfg: sc });
    await expect(p).rejects.toMatchObject({ errorClass: 'invalid_output' });
    expect(model.calls).toBe(2);
  });
  it('says so when the bad answer was cut off at the output limit', async () => {
    const cutOff = { raw: new AIMessage({ content: '{"title": "a', usage_metadata: { input_tokens: 100, output_tokens: 2000, total_tokens: 2100 }, response_metadata: { stop_reason: 'max_tokens' } }), parsed: null };
    const { p } = run([cutOff, cutOff], { cfg: sc });
    await expect(p).rejects.toThrow(/cut off at the agent's max output tokens/);
  });
  it('retries an answer the SDK itself refused, with its reason, and counts both as billed', async () => {
    const refused = () => schema.safeParse({ title: 'a', n: 'many' }).error!; // the OpenAI SDK throws this from inside the call
    const first = run([refused(), reply({ title: 'a', n: 2 })], { cfg: sc });
    expect((await first.p).parsed).toEqual({ title: 'a', n: 2 });
    expect(String(first.model.seen[1].at(-1)!.content)).toMatch(/did not match the required schema.*expected number/s);
    expect(first.records).toMatchObject([{ status: 'error', errorClass: 'invalid_output' }, { status: 'ok' }]);
    expect(first.records[0].costUsd).toBeGreaterThan(0);
    const twice = run([refused(), refused(), reply({ title: 'a', n: 2 })], { cfg: sc });
    await expect(twice.p).rejects.toMatchObject({ errorClass: 'invalid_output', message: expect.stringMatching(/after one retry \(n: /) });
    expect(twice.model.calls).toBe(2);
  });
  it('retries an answer that arrived as broken JSON, without repeating its text', async () => {
    const broken = () => { try { return JSON.parse('{"title": "private words'); } catch (e) { return e as Error; } };
    const once = run([broken(), reply({ title: 'a', n: 2 })], { cfg: sc });
    expect((await once.p).parsed).toEqual({ title: 'a', n: 2 });
    const err = await run([broken(), broken()], { cfg: sc }).p.catch((e) => e);
    expect(err).toMatchObject({ errorClass: 'invalid_output', message: expect.stringMatching(/not complete JSON/) });
    expect(err.message).not.toContain('private words');
  });
  it('records a reply the SDK refused at the output limit as billed, and does not retry it', async () => {
    const deepseek = { ...sc, provider: 'openrouter' as const, model: 'deepseek/deepseek-v4.1-flash-1214' };
    const { model, records, p } = run([new Error('Could not parse response content as the length limit was reached'), reply({ title: 'a', n: 1 })], { cfg: deepseek });
    await expect(p).rejects.toMatchObject({ errorClass: 'invalid_output', message: expect.stringMatching(/cut off at the output limit \(9000 tokens, 8000 of them for reasoning\)/) });
    expect(model.calls).toBe(1);
    expect(records).toMatchObject([{ status: 'error', errorClass: 'invalid_output', outputTokens: 9000 }]);
    expect(records[0].costUsd).toBeCloseTo(priceUsd(reg.get('openrouter', 'deepseek/deepseek-v4.1-flash-1214'), records[0].inputTokens, 9000), 10);
  });
});

describe('step 8: tool calls', () => {
  it('runs a tool and returns the result to the model', async () => {
    const lookup = tool(async () => 'FIXED-RESULT', { name: 'lookup', description: 'look something up', schema: z.object({ q: z.string() }) });
    const call = new AIMessage({ content: '', tool_calls: [{ name: 'lookup', args: { q: 'x' }, id: 't1', type: 'tool_call' }], usage_metadata: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } });
    const model = new FakeModel([call, ai('The answer is FIXED-RESULT')]);
    const r = await runWithTools({ cfg, creds, messages: [new HumanMessage('go')], tools: [lookup], registry: reg, sleep, log: () => {}, model: model as never });
    expect(r.message.content).toBe('The answer is FIXED-RESULT');
    expect(model.seen[1].at(-1)).toMatchObject({ content: 'FIXED-RESULT', tool_call_id: 't1' });
  });
  it('stops a model that never stops calling tools', async () => {
    const call = new AIMessage({ content: '', tool_calls: [{ name: 'nope', args: {}, id: 't', type: 'tool_call' }] });
    const model = new FakeModel(Array.from({ length: 10 }, () => call));
    await expect(
      runWithTools({ cfg, creds, messages: [new HumanMessage('go')], tools: [], registry: reg, sleep, log: () => {}, model: model as never, maxTurns: 3 }),
    ).rejects.toThrow(/did not finish/);
    expect(model.calls).toBe(3);
  });
});
