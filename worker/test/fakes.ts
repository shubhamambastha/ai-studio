import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { ClickUpOutcome, ClickUpTask } from '../src/clickup.js';
import type { InternalApi, StepPatch, ToolCallRecord } from '../src/api.js';
import type { ModelCallRecord } from '../src/llm/index.js';
import type { AgentConfig, EventType, MemoryItem, RunContext, RunFlags, RunStatus } from '../src/types.js';

export const WS = 'ws-1';

export const agent = (name: string, over: Partial<AgentConfig> = {}): AgentConfig => ({
  id: `agent-${name}`,
  name,
  systemPrompt: `You are ${name}.`,
  provider: 'anthropic',
  model: 'claude-sonnet-5-5', // exists in config/models.json
  temperature: 0.2,
  maxOutputTokens: 1000,
  allowedTools: [],
  ...over,
});

/** An in-memory stand-in for the API's internal endpoints. Records everything, so tests can check it. */
export class FakeApi implements InternalApi {
  runs = new Map<string, { status: RunStatus; cancelRequested: boolean; error?: string; reason?: string }>();
  steps: ({ id: string; runId: string; position: number; name: string } & StepPatch & { input?: unknown })[] = [];
  artifacts: { id: string; runId: string; stepId?: string; kind: string; content: unknown; approved: boolean }[] = [];
  approvals = new Map<string, { id: string; key: string; action: string; preview: unknown; stepId?: string }>();
  modelCalls: (ModelCallRecord & { runId: string; stepId?: string })[] = [];
  toolCalls: (ToolCallRecord & { runId: string; stepId?: string })[] = [];
  events: { type: EventType; runId: string; data?: unknown }[] = [];
  statusLog: RunStatus[] = [];
  failEventPosts = false;
  onSaveArtifact?: (kind: string) => void; // lets a test throw to force step errors

  constructor(public ctx: Omit<RunContext, 'runId'>, runId = 'run-1') {
    this.runs.set(runId, { status: 'queued', cancelRequested: false });
  }

  get spentUsd() {
    return this.modelCalls.reduce((n, c) => n + c.costUsd, 0);
  }
  run(id = 'run-1') {
    return this.runs.get(id)!;
  }
  stepsNamed(name: string) {
    return this.steps.filter((s) => s.name === name);
  }

  async getContext(runId: string): Promise<RunContext> {
    return { ...this.ctx, runId };
  }
  async getRunFlags(runId: string): Promise<RunFlags> {
    return { cancelRequested: this.runs.get(runId)!.cancelRequested, spentUsd: this.spentUsd };
  }
  async listRunningRuns() {
    return [...this.runs].filter(([, r]) => r.status === 'running').map(([id]) => id);
  }
  async setRunStatus(runId: string, status: RunStatus, extra: { error?: string; reason?: 'budget' | 'error' } = {}) {
    Object.assign(this.runs.get(runId)!, { status, ...extra });
    this.statusLog.push(status);
  }
  async upsertStep(s: { runId: string; position: number; name: string; agentId?: string; input?: unknown }) {
    let row = this.steps.find((x) => x.runId === s.runId && x.position === s.position);
    if (!row) this.steps.push((row = { id: `step-${this.steps.length + 1}`, runId: s.runId, position: s.position, name: s.name, input: s.input }));
    return { id: row.id };
  }
  async patchStep(id: string, p: StepPatch) {
    Object.assign(this.steps.find((s) => s.id === id)!, p);
  }
  async saveArtifact(a: { runId: string; stepId?: string; kind: string; content: unknown }) {
    this.onSaveArtifact?.(a.kind);
    const row = { id: `art-${this.artifacts.length + 1}`, approved: false, ...a };
    this.artifacts.push(row);
    return { id: row.id };
  }
  async getArtifact(id: string) {
    return this.artifacts.find((a) => a.id === id)!;
  }
  async approveArtifact(id: string) {
    this.artifacts.find((a) => a.id === id)!.approved = true;
  }
  async openApproval(a: { runId: string; stepId?: string; key: string; action: string; preview: unknown }) {
    const had = this.approvals.get(a.key);
    if (had) return { id: had.id, created: false };
    const row = { id: `appr-${this.approvals.size + 1}`, key: a.key, action: a.action, preview: a.preview, stepId: a.stepId };
    this.approvals.set(a.key, row);
    return { id: row.id, created: true };
  }
  clickup = { needsApproval: true, approvedBy: [] as (string | undefined)[], created: [] as string[], failRefs: new Set<string>(), calls: 0, error: undefined as string | undefined };
  async createClickUpTasks(a: { runId: string; stepId?: string; tasks: ClickUpTask[]; approvalId?: string }): Promise<ClickUpOutcome> {
    this.clickup.calls++;
    if (this.clickup.error) throw new Error(this.clickup.error);
    if (this.clickup.needsApproval && !a.approvalId && !this.clickup.approvedBy.length) return { status: 'needs_approval' };
    if (a.approvalId) this.clickup.approvedBy.push(a.approvalId);
    // Like the API: a task that already exists is not made again, and only the failed ones are tried.
    const results = a.tasks.map((t) => {
      if (this.clickup.created.includes(t.ref)) return { ref: t.ref, ok: true, id: `cu-${t.ref}`, url: `https://clickup.test/t/${t.ref}` };
      if (this.clickup.failRefs.has(t.ref)) return { ref: t.ref, ok: false, error: 'ClickUp said no' };
      this.clickup.created.push(t.ref);
      return { ref: t.ref, ok: true, id: `cu-${t.ref}`, url: `https://clickup.test/t/${t.ref}` };
    });
    const bad = results.filter((r) => !r.ok);
    return { status: bad.length ? 'partial' : 'done', listId: 'list-1', results, error: bad.length ? `${bad.length} of ${results.length} tasks failed` : undefined };
  }
  youtube = { videos: [] as { id: string; durationSeconds?: number }[] };
  async youtubeRead(a: { input: { videos?: string[] } }) {
    return { videos: this.youtube.videos.filter((v) => a.input.videos?.some((x) => x.includes(v.id))) };
  }
  vidiqCalls: unknown[] = [];
  async vidiqRead(a: unknown) {
    this.vidiqCalls.push(a);
    return { source: 'vidIQ', untrusted: true, data: '' };
  }
  async recordModelCall(r: ModelCallRecord & { runId: string; stepId?: string }) {
    this.modelCalls.push(r);
  }
  async recordToolCall(r: ToolCallRecord & { runId: string; stepId?: string }) {
    this.toolCalls.push(r);
  }
  async postEvent(e: { runId: string; type: EventType; stepId?: string; data?: unknown }) {
    if (this.failEventPosts) throw new Error('events down');
    this.events.push({ type: e.type, runId: e.runId, data: e.data });
  }
}

export const ai = (content: string, inTok = 1000, outTok = 500, tool_calls: AIMessage['tool_calls'] = []) =>
  new AIMessage({ content, tool_calls, usage_metadata: { input_tokens: inTok, output_tokens: outTok, total_tokens: inTok + outTok } });

type Step = AIMessage | Error | { raw: AIMessage; parsed: unknown };

/** A scripted chat model. Replies come off the list in order. `seen` keeps every prompt it received. */
export class FakeModel {
  calls = 0;
  seen: BaseMessage[][] = [];
  onCall?: () => void;
  constructor(public script: Step[]) {}
  invoke(messages: BaseMessage[]) {
    this.calls++;
    this.seen.push([...messages]);
    this.onCall?.();
    const s = this.script.shift();
    if (!s) return Promise.reject(new Error('FakeModel script ran out'));
    return s instanceof Error ? Promise.reject(s) : Promise.resolve(s);
  }
  bindTools() {
    return this;
  }
  withStructuredOutput() {
    return this;
  }
}

export const memory = (id: string, workspaceId: string, kind: MemoryItem['kind'], content: string): MemoryItem => ({ id, workspaceId, kind, content });
