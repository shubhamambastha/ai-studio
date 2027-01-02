import { createHash } from 'node:crypto';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { redact } from './credentials.js';
import { ZodError } from 'zod';
import { backoffMs, classify, MAX_ATTEMPTS, RETRYABLE } from './errors.js';
import { createChatModel } from './factory.js';
import { validateProviderOptions } from './options.js';
import { outputCeiling, priceUsd, Registry, type ModelEntry } from './registry.js';
import { isClaude, LlmError, type AgentModelConfig, type CallSink, type ModelCallRecord, type ProviderCredentials } from './types.js';

export interface CallOptions {
  cfg: AgentModelConfig;
  creds: ProviderCredentials;
  messages: BaseMessage[];
  tools?: StructuredToolInterface[]; // not combinable with cfg.outputSchema
  remainingBudgetUsd?: number; // refuse a call whose worst case would not fit
  sink?: CallSink; // one record per attempt, for POST /internal/model-calls
  // Test hooks.
  model?: BaseChatModel;
  registry?: Registry;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

export interface CallResult {
  message: AIMessage;
  parsed?: unknown; // set when cfg.outputSchema is set
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

const defaultRegistry = new Registry();
const defaultLog = (line: string) => process.stderr.write(line + '\n');
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const textOf = (m: BaseMessage) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));

/** Worst case: estimated input plus the full output allowance, priced from the registry. */
// ponytail: chars/4 token estimate, ignores tool schemas. Swap in a real tokenizer if the guard misses.
export function worstCaseUsd(entry: ModelEntry, messages: BaseMessage[], maxOutputTokens: number): number {
  const chars = messages.reduce((n, m) => n + textOf(m).length, 0);
  return priceUsd(entry, Math.ceil(chars / 4), maxOutputTokens);
}

async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ac = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ac.abort();
      reject(new LlmError('timeout', `Model call exceeded ${ms} ms`));
    }, ms);
  });
  try {
    return await Promise.race([fn(ac.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function callModel(o: CallOptions): Promise<CallResult> {
  const { cfg, creds } = o;
  const schema = cfg.outputSchema;
  if (schema && o.tools?.length) throw new LlmError('invalid_request', 'Use tools or outputSchema, not both, in one call');

  const reg = o.registry ?? defaultRegistry;
  const entry = reg.get(cfg.provider, cfg.model); // unknown model throws here, before any network call
  validateProviderOptions(cfg.provider, cfg.providerOptions); // also guards an injected model
  const base = o.model ?? createChatModel(cfg, creds, reg);
  // The factories cover all three providers, and each implements bindTools and withStructuredOutput.
  const runnable: any = schema
    ? base.withStructuredOutput(schema, {
        includeRaw: true,
        // Claude 5 rejects the forced tool choice the default method uses (400, checked 2026-11-29), so use the JSON schema mode.
        // That holds for a Claude model reached through OpenRouter too.
        ...(isClaude(cfg) ? { method: 'jsonSchema' as const } : {}),
      })
    : o.tools?.length
      ? base.bindTools!(o.tools)
      : base;

  const sleep = o.sleep ?? defaultSleep;
  const log = o.log ?? defaultLog;
  let attempt = 0; // counts every model request, retries and validation retries alike
  let inputTokens = 0, outputTokens = 0, costUsd = 0;

  const record = async (r: ModelCallRecord) => {
    log(JSON.stringify({ evt: 'model_call', ...r })); // no prompt, output or key: see step 15
    try {
      await o.sink?.(r);
    } catch {
      log(JSON.stringify({ evt: 'model_call_sink_failed', provider: r.provider, model: r.model, attempt: r.attempt }));
    }
  };

  async function invokeOnce(messages: BaseMessage[]) {
    const promptHash = createHash('sha256').update(JSON.stringify(messages.map((m) => [m.type, m.content]))).digest('hex');
    const promptChars = messages.reduce((n, m) => n + textOf(m).length, 0);
    for (let tries = 1; ; tries++) {
      if (o.remainingBudgetUsd !== undefined) {
        const worst = worstCaseUsd(entry, messages, outputCeiling(entry, cfg.maxOutputTokens));
        if (worst > o.remainingBudgetUsd - costUsd) {
          throw new LlmError('budget', `Worst case $${worst.toFixed(4)} exceeds the remaining budget $${(o.remainingBudgetUsd - costUsd).toFixed(4)}`);
        }
      }
      attempt++;
      const t0 = Date.now();
      const common = { provider: cfg.provider, model: cfg.model, attempt, promptHash, promptChars };
      try {
        const out = await withTimeout<any>(cfg.timeoutMs,(signal) => runnable.invoke(messages, { signal }));
        const raw: AIMessage = schema ? out.raw : out;
        const inTok = raw.usage_metadata?.input_tokens ?? 0;
        const outTok = raw.usage_metadata?.output_tokens ?? 0;
        const cost = priceUsd(entry, inTok, outTok);
        inputTokens += inTok; outputTokens += outTok; costUsd += cost;
        await record({ ...common, inputTokens: inTok, outputTokens: outTok, costUsd: cost, latencyMs: Date.now() - t0, status: 'ok' });
        return { raw, parsed: schema ? out.parsed : undefined, refused: undefined };
      } catch (e) {
        // The OpenAI SDK, which OpenRouter calls use, parses and checks the answer itself and throws what it finds.
        // A parse error can quote the answer, so it is replaced.
        const refused = !schema ? undefined
          : e instanceof SyntaxError ? new ZodError([{ code: 'custom', path: [], message: 'the answer was not complete JSON', input: undefined }])
          : Array.isArray((e as ZodError)?.issues) ? (e as ZodError) : undefined;
        const errorClass = refused ? 'invalid_output' : classify(e);
        if (errorClass === 'invalid_output') {
          // A refused answer, or one that stopped at the output limit. The SDK drops the usage, but the call was billed:
          // record the full ceiling, the most it can have cost, with the input estimated from the prompt.
          const ceiling = outputCeiling(entry, cfg.maxOutputTokens);
          const inTok = Math.ceil(promptChars / 4);
          const cost = priceUsd(entry, inTok, ceiling);
          inputTokens += inTok; outputTokens += ceiling; costUsd += cost;
          await record({ ...common, inputTokens: inTok, outputTokens: ceiling, costUsd: cost, latencyMs: Date.now() - t0, status: 'error', errorClass });
          if (refused) return { raw: new AIMessage(''), parsed: undefined, refused };
          const room = entry.reasoningTokens ? `, ${entry.reasoningTokens} of them for reasoning` : '';
          throw new LlmError(errorClass, `The answer was cut off at the output limit (${ceiling} tokens${room}): raise the agent's max output tokens`);
        }
        await record({ ...common, inputTokens: 0, outputTokens: 0, costUsd: 0, latencyMs: Date.now() - t0, status: 'error', errorClass });
        if (!RETRYABLE.has(errorClass) || tries >= MAX_ATTEMPTS) {
          throw new LlmError(errorClass, redact(e instanceof Error ? e.message : String(e), creds));
        }
        await sleep(backoffMs(tries));
      }
    }
  }

  let { raw, parsed, refused } = await invokeOnce(o.messages);
  if (schema) {
    const verify = () => (refused ? { success: false as const, error: refused } : schema.safeParse(parsed));
    let check = verify();
    if (!check.success) {
      // One retry with the validation error. The raw reply is left out so tool-call replies stay valid for every provider.
      const note = `Your last answer did not match the required schema: ${check.error.message.slice(0, 500)}. Answer again, matching the schema exactly.`;
      ({ raw, parsed, refused } = await invokeOnce([...o.messages, new HumanMessage(note)]));
      check = verify();
      if (!check.success) {
        // Paths and rule messages only, never the model's text, so the failed step says which rule was broken.
        const why = check.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
        // A reply that stopped at the output limit is cut off mid-answer and fails the schema for that reason alone.
        const cut = (raw as { response_metadata?: { stop_reason?: string; finish_reason?: string } }).response_metadata;
        const atLimit = cut?.stop_reason === 'max_tokens' || cut?.finish_reason === 'length';
        throw new LlmError('invalid_output', `Model output did not match the schema after one retry (${atLimit ? "the answer was cut off at the agent's max output tokens: raise it" : why})`);
      }
    }
    parsed = check.data;
  }
  return { message: raw, parsed, inputTokens, outputTokens, costUsd };
}

export interface ToolLoopResult {
  message: AIMessage; // the final reply, with no tool calls
  messages: BaseMessage[];
  costUsd: number;
}

/** Model call, run the requested tools, send the results back, repeat until the model answers. */
export async function runWithTools(o: CallOptions & { tools: StructuredToolInterface[]; maxTurns?: number }): Promise<ToolLoopResult> {
  const messages = [...o.messages];
  const maxTurns = o.maxTurns ?? 5; // T8: a looping agent must not spend without limit
  let costUsd = 0;
  for (let turn = 0; turn < maxTurns; turn++) {
    const r = await callModel({
      ...o,
      messages,
      remainingBudgetUsd: o.remainingBudgetUsd === undefined ? undefined : o.remainingBudgetUsd - costUsd,
    });
    costUsd += r.costUsd;
    messages.push(r.message);
    const calls = r.message.tool_calls ?? [];
    if (!calls.length) return { message: r.message, messages, costUsd };
    for (const c of calls) {
      const tool = o.tools.find((t) => t.name === c.name);
      let content: string;
      try {
        if (!tool) throw new Error(`No such tool: ${c.name}`);
        const out = await tool.invoke(c.args);
        content = typeof out === 'string' ? out : JSON.stringify(out);
      } catch (e) {
        content = `Error: ${e instanceof Error ? e.message : String(e)}`; // the model sees it and can adapt
      }
      messages.push(new ToolMessage({ content, tool_call_id: c.id ?? c.name, name: c.name }));
    }
  }
  throw new LlmError('other', `Tool loop did not finish in ${maxTurns} turns`);
}
