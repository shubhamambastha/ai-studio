import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { toJSONSchema, type ZodType } from 'zod';
import type { ToolCallRecord } from './api.js';
import { callModel, type CallSink, type ProviderCredentials, type Registry } from './llm/index.js';
import { SCHEMAS, type SchemaName } from './schemas.js';
import { redactInput } from './tools.js';
import { FatalError, type AgentConfig } from './types.js';

/** Everything an agent graph needs from the outside. The graph itself has no agent-specific code. */
export interface AgentDeps {
  tools: StructuredToolInterface[]; // already filtered by the agent's allowlist
  creds: ProviderCredentials;
  sink: CallSink; // one record per model attempt
  onToolCall: (r: ToolCallRecord) => void | Promise<void>;
  checkCancel: () => Promise<void>; // throws CancelledError
  remainingBudgetUsd?: number; // what this step may still spend
  // Test hooks.
  model?: BaseChatModel;
  registry?: Registry;
  call?: typeof callModel;
}

const State = Annotation.Root({
  messages: Annotation<BaseMessage[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  turns: Annotation<number>({ reducer: (_, b) => b, default: () => 0 }),
  costUsd: Annotation<number>({ reducer: (_, b) => b, default: () => 0 }),
  output: Annotation<unknown>(),
});
type S = typeof State.State;

const text = (m: BaseMessage) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
const DEFAULT_TIMEOUT_MS = 300_000; // a full script took 87 s for 11,000 tokens, and a timeout is not retried
const DEFAULT_MAX_TURNS = 5; // a looping agent must not spend without limit

export function schemaFor(cfg: AgentConfig): ZodType | undefined {
  if (!cfg.outputSchema) return undefined;
  const s = SCHEMAS[cfg.outputSchema as SchemaName];
  if (!s) throw new FatalError(`Agent "${cfg.name}" names an unknown output schema "${cfg.outputSchema}"`);
  return s;
}

/**
 * Builds the loop for any agent from its configuration:
 *   agent -> tools -> check -> agent ... -> structure (only when the config has an output schema)
 * An agent with no tools skips the loop, and one with no schema skips `structure`.
 * Budget is checked inside callModel before every request, cancel before every model call and after every tool round.
 */
export function buildAgentGraph(cfg: AgentConfig, deps: AgentDeps) {
  const schema = schemaFor(cfg);
  const hasTools = deps.tools.length > 0;
  const maxTurns = cfg.maxTurns ?? DEFAULT_MAX_TURNS;
  const call = deps.call ?? callModel;
  const modelCfg = {
    provider: cfg.provider,
    model: cfg.model,
    temperature: cfg.temperature,
    maxOutputTokens: cfg.maxOutputTokens,
    timeoutMs: cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    providerOptions: cfg.providerOptions,
  };
  const remaining = (s: S) => (deps.remainingBudgetUsd === undefined ? undefined : deps.remainingBudgetUsd - s.costUsd);
  const base = { creds: deps.creds, sink: deps.sink, model: deps.model, registry: deps.registry };

  // Node names are typed only along chained calls; ours depend on the config, so the builder is untyped.
  const g: any = new StateGraph(State);

  g.addNode('agent', async (s: S) => {
    await deps.checkCancel();
    const r = await call({ ...base, cfg: modelCfg, messages: s.messages, tools: hasTools ? deps.tools : undefined, remainingBudgetUsd: remaining(s) });
    return { messages: [r.message], turns: s.turns + 1, costUsd: s.costUsd + r.costUsd };
  });

  g.addNode('tools', async (s: S) => {
    const last = s.messages.at(-1) as AIMessage;
    const out: ToolMessage[] = [];
    for (const c of last.tool_calls ?? []) {
      const t = deps.tools.find((x) => x.name === c.name);
      const t0 = Date.now();
      let content: string;
      let error: string | undefined;
      try {
        if (!t) throw new Error(`No such tool: ${c.name}`);
        const res = await t.invoke(c.args);
        content = typeof res === 'string' ? res : JSON.stringify(res);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
        content = `Error: ${error}`; // the model sees it and can adapt
      }
      await deps.onToolCall({
        toolName: c.name,
        inputRedacted: redactInput(c.args),
        outputSummary: content.slice(0, 200),
        status: error ? 'error' : 'ok',
        error,
        durationMs: Date.now() - t0,
      });
      out.push(new ToolMessage({ content, tool_call_id: c.id ?? c.name, name: c.name }));
    }
    return { messages: out };
  });

  g.addNode('check', async (s: S) => {
    await deps.checkCancel();
    if (s.turns >= maxTurns && !schema) throw new FatalError(`Agent "${cfg.name}" hit the turn limit (${maxTurns}) without a final answer`);
    return {};
  });

  if (schema) {
    g.addNode('structure', async (s: S) => {
      await deps.checkCancel();
      const messages = s.turns > 0 ? [...s.messages, new HumanMessage('Give your final answer now, in the required shape and within every limit.')] : s.messages;
      const r = await call({ ...base, cfg: { ...modelCfg, outputSchema: schema }, messages, remainingBudgetUsd: remaining(s) });
      return { output: r.parsed, costUsd: s.costUsd + r.costUsd };
    });
    g.addEdge('structure', END);
  }

  const finish = schema ? 'structure' : END;
  g.addConditionalEdges(START, () => (hasTools || !schema ? 'agent' : 'structure'), schema ? ['agent', 'structure'] : ['agent']);
  g.addConditionalEdges('agent', (s: S) => ((s.messages.at(-1) as AIMessage).tool_calls?.length ? 'tools' : finish), schema ? ['tools', 'structure'] : ['tools', END]);
  g.addEdge('tools', 'check');
  g.addConditionalEdges('check', (s: S) => (s.turns >= maxTurns ? finish : 'agent'), schema ? ['agent', 'structure'] : ['agent', END]);

  return g.compile();
}

export interface AgentResult {
  output: unknown; // the parsed object when the config has a schema, else the reply text
  costUsd: number;
  turns: number;
}

/** The answer's shape in the prompt. Providers get it with the last call too, but don't enforce its limits on length and count. */
const shapeNote = (schema: ZodType) =>
  `Your final answer must match this JSON schema. Keep to every limit on length and count, and stay well under each maxLength:\n${JSON.stringify(toJSONSchema(schema))}`;

export async function runAgent(cfg: AgentConfig, deps: AgentDeps, messages: BaseMessage[]): Promise<AgentResult> {
  const schema = schemaFor(cfg);
  if (schema) {
    // Joined to the agent's own system prompt: some providers take only one.
    const [first, ...rest] = messages;
    messages = first?.type === 'system' ? [new SystemMessage(`${text(first)}\n\n${shapeNote(schema)}`), ...rest] : [new SystemMessage(shapeNote(schema)), ...messages];
  }
  const s = await buildAgentGraph(cfg, deps).invoke({ messages }, { recursionLimit: 50 });
  return { output: s.output ?? text(s.messages.at(-1)!), costUsd: s.costUsd, turns: s.turns };
}
