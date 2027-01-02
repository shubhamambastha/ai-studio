import type { ClickUpOutcome, ClickUpTask } from './clickup.js';
import type { ModelCallRecord } from './llm/index.js';
import type { EventType, RunContext, RunFlags, RunStatus, StepStatus } from './types.js';

/**
 * Everything the worker asks of the API. Product records are written only through here.
 * The worker never sees a database role for `public`, so this is the only door.
 * Part 2 must implement these (see docs/build/04-langgraph-worker.md, "Contract with part 2").
 */
export interface InternalApi {
  getContext(runId: string): Promise<RunContext>;
  getRunFlags(runId: string): Promise<RunFlags>;
  listRunningRuns(): Promise<string[]>;
  setRunStatus(runId: string, status: RunStatus, extra?: { error?: string; reason?: 'budget' | 'error' }): Promise<void>;
  /** Idempotent on (runId, position): a replayed node gets the same step back. */
  upsertStep(s: { runId: string; position: number; name: string; agentId?: string; input?: unknown }): Promise<{ id: string }>;
  patchStep(id: string, p: StepPatch): Promise<void>;
  saveArtifact(a: { runId: string; stepId?: string; kind: string; content: unknown }): Promise<{ id: string }>;
  getArtifact(id: string): Promise<{ id: string; kind: string; content: unknown; workspaceId?: string; approved?: boolean }>;
  approveArtifact(id: string): Promise<void>;
  /** Idempotent on `key`: re-opening after a resume returns the same approval with created=false. */
  openApproval(a: { runId: string; stepId?: string; key: string; action: string; preview: unknown }): Promise<{ id: string; created: boolean }>;
  /**
   * Sends the tasks to ClickUp through the API, once per run, step and batch. With no `approvalId` the API answers `needs_approval`
   * when the policy asks for approval and none has been given. Send the id of an approved approval to go ahead.
   * Calling again after a partial failure sends only the tasks that failed.
   */
  createClickUpTasks(a: { runId: string; stepId?: string; tasks: ClickUpTask[]; approvalId?: string }): Promise<ClickUpOutcome>;
  /** Reads YouTube through the API, which holds the key, the cache and the run's quota budget. */
  youtubeRead(a: { runId: string; input: { channel?: string; videos?: string[]; maxVideos?: number } }): Promise<{ videos?: { id: string; durationSeconds?: number }[] }>;
  /** Reads vidIQ through the API, which holds the key, the cache and the run's credit budget. */
  vidiqRead(a: { runId: string; input: { tool: 'keywords'; keyword: string; mode?: string } | { tool: 'outliers'; keyword: string; contentType?: string } | { tool: 'title_score'; title: string; contentType?: string } }): Promise<unknown>;
  /** Without a run for a call outside one, such as drafting an agent. */
  recordModelCall(r: ModelCallRecord & { runId?: string; stepId?: string }): Promise<void>;
  recordToolCall(r: ToolCallRecord & { runId: string; stepId?: string }): Promise<void>;
  postEvent(e: { runId: string; type: EventType; stepId?: string; data?: unknown }): Promise<void>;
}

export interface StepPatch {
  status?: StepStatus;
  output?: unknown;
  attempts?: number;
  provider?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  error?: string;
}

export interface ToolCallRecord {
  toolName: string;
  inputRedacted: unknown;
  outputSummary: string;
  status: 'ok' | 'error';
  error?: string;
  durationMs: number;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** fetch with the service token and retries. Retries network errors, 429 and 5xx; never other 4xx. */
export class HttpApi implements InternalApi {
  constructor(
    private baseUrl: string,
    private token: string,
    private o: { attempts?: number; backoffMs?: number; fetch?: typeof fetch } = {},
  ) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const attempts = this.o.attempts ?? 3;
    const f = this.o.fetch ?? fetch;
    for (let n = 1; ; n++) {
      try {
        const res = await f(this.baseUrl + path, {
          method,
          headers: { 'content-type': 'application/json', 'x-internal-token': this.token },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
        const permanent = res.status !== 429 && res.status < 500;
        // A 4xx says why ("CLICKUP_LIST_ID is not set"), and retrying cannot change it, so the reason goes into the error.
        const why = permanent ? ((await res.json().catch(() => null)) as { message?: unknown } | null)?.message : undefined;
        const err = new Error(`${method} ${path} -> ${res.status}${typeof why === 'string' ? `: ${why}` : ''}`);
        if (permanent) throw Object.assign(err, { permanent: true });
        throw err;
      } catch (e) {
        if ((e as { permanent?: boolean }).permanent || n >= attempts) throw e;
        await wait((this.o.backoffMs ?? 250) * 2 ** (n - 1));
      }
    }
  }

  getContext = (id: string) => this.call<RunContext>('GET', `/internal/runs/${id}/context`);
  getRunFlags = (id: string) => this.call<RunFlags>('GET', `/internal/runs/${id}/flags`);
  listRunningRuns = async () => (await this.call<{ ids: string[] }>('GET', '/internal/runs?status=running')).ids;
  setRunStatus = (id: string, status: RunStatus, extra = {}) => this.call<void>('POST', `/internal/runs/${id}/status`, { status, ...extra });
  upsertStep = (s: Parameters<InternalApi['upsertStep']>[0]) => this.call<{ id: string }>('POST', '/internal/steps', s);
  patchStep = (id: string, p: StepPatch) => this.call<void>('PATCH', `/internal/steps/${id}`, p);
  saveArtifact = (a: Parameters<InternalApi['saveArtifact']>[0]) => this.call<{ id: string }>('POST', '/internal/artifacts', a);
  getArtifact = (id: string) => this.call<{ id: string; kind: string; content: unknown; workspaceId?: string; approved?: boolean }>('GET', `/internal/artifacts/${id}`);
  approveArtifact = (id: string) => this.call<void>('PATCH', `/internal/artifacts/${id}`, { approved: true });
  openApproval = (a: Parameters<InternalApi['openApproval']>[0]) => this.call<{ id: string; created: boolean }>('POST', '/internal/approvals', a);
  createClickUpTasks = (a: Parameters<InternalApi['createClickUpTasks']>[0]) => this.call<ClickUpOutcome>('POST', '/internal/clickup/tasks', a);
  youtubeRead = (a: Parameters<InternalApi['youtubeRead']>[0]) => this.call<Awaited<ReturnType<InternalApi['youtubeRead']>>>('POST', '/internal/youtube/read', a);
  vidiqRead = (a: Parameters<InternalApi['vidiqRead']>[0]) => this.call<unknown>('POST', '/internal/vidiq/read', a);
  recordModelCall = (r: Parameters<InternalApi['recordModelCall']>[0]) => this.call<void>('POST', '/internal/model-calls', r);
  recordToolCall = (r: Parameters<InternalApi['recordToolCall']>[0]) => this.call<void>('POST', '/internal/tool-calls', r);
  postEvent = (e: Parameters<InternalApi['postEvent']>[0]) => this.call<void>('POST', '/internal/events', e);
}
