import { createHash } from 'node:crypto';
import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { config } from '../config.js';
import { ExternalActionsService } from './external-actions.service.js';

export interface Context {
  workspaceId?: string;
  runId?: string;
  stepId?: string;
  approvalId?: string;
}

// Titles and links only. Never content from an artifact (docs/integrations.md).
export interface Notification {
  type: string;
  runId?: string;
  title: string;
  message?: string;
  link?: string;
}

export interface ClickUpTask {
  ref: string; // unique in the batch. Results come back keyed by it
  name: string;
  description?: string;
  parentRef?: string; // another task in the batch that has no parent (an epic)
  parentId?: string; // a task that already exists in ClickUp. Set by retries, not by callers
  points?: number | null;
  tags?: string[];
}

export interface TaskResult {
  ref: string;
  ok: boolean;
  id?: string;
  url?: string;
  error?: string;
}

const sortedJson = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x);

// The key for a ClickUp batch: the run, the step, and a hash of the approved batch. Editing the plan
// makes a new batch and a new key. Sending the same batch again finds the old row.
export function clickUpKey(runId: string, stepId: string, tasks: ClickUpTask[]) {
  return `clickup:${runId}:${stepId}:${createHash('sha256').update(sortedJson(tasks)).digest('hex').slice(0, 16)}`;
}

@Injectable()
export class N8nService {
  constructor(private readonly actions: ExternalActionsService) {}

  private async post(path: string, body: object, timeoutMs: number) {
    if (!config.n8n.webhookUrl) throw new Error('N8N_WEBHOOK_URL is not set');
    if (!config.n8n.webhookSecret) throw new Error('N8N_WEBHOOK_SECRET is not set');
    const res = await fetch(`${config.n8n.webhookUrl}/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-secret': config.n8n.webhookSecret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`n8n /${path} answered ${res.status}`);
    return res.json();
  }

  // One notification per key, however many times the job is retried. Use a key like
  // `notify:${approvalId}` or `notify:${runId}:failed`.
  notify(key: string, n: Notification, ctx: Context = {}) {
    return this.actions.run({ key, provider: 'n8n', actionType: 'notify', ...ctx }, n, async () => {
      await this.post('notify', n, 30_000);
      return { response: { ok: true }, complete: true };
    });
  }

  // Creates the tasks once per key. Needs the action to be approved first (policy clickup.create_tasks).
  // If some tasks fail, the row is marked failed and the same call again sends only those.
  async createClickUpTasks(key: string, tasks: ClickUpTask[], ctx: Context & { listId?: string } = {}) {
    const { listId = config.n8n.clickupListId, ...ref } = ctx;
    if (!listId) throw new Error('CLICKUP_LIST_ID is not set');
    const out = await this.actions.run(
      { key, provider: 'clickup', actionType: 'clickup.create_tasks', ...ref },
      { listId, tasks },
      async (previous) => {
        const done = new Map(((previous as { results?: TaskResult[] } | null)?.results ?? []).filter((r) => r.ok).map((r) => [r.ref, r]));
        const todo = tasks.filter((t) => !done.has(t.ref)).map((t) => {
          const parent = t.parentRef ? done.get(t.parentRef) : undefined;
          if (!parent) return t;
          // Its parent already exists: attach to the real task instead of a task in this batch.
          return { ...t, parentRef: undefined, parentId: parent.id };
        });
        const sent = (await this.post('clickup-create', { idempotencyKey: key, listId, tasks: todo }, 600_000)) as { results: TaskResult[] };
        const fresh = new Map(sent.results.map((r) => [r.ref, r]));
        const results = tasks.map((t) => done.get(t.ref) ?? fresh.get(t.ref) ?? { ref: t.ref, ok: false, error: 'n8n returned no result' });
        const failed = results.filter((r) => !r.ok);
        return {
          response: { results },
          complete: failed.length === 0,
          error: failed.length ? `${failed.length} of ${results.length} tasks failed. First: ${failed[0].ref}: ${failed[0].error}` : undefined,
        };
      },
    );
    return { complete: out.complete, results: (out.response as { results: TaskResult[] }).results };
  }

  /**
   * The worker's door to ClickUp (POST /internal/clickup/tasks). With no `approvalId` it answers `needs_approval` while the policy
   * asks for one and the key has none, and sends nothing. Otherwise it sends once per key. After a partial failure the same
   * call sends only the tasks that failed.
   */
  async createForRun(a: { runId: string; stepId?: string; approvalId?: string; tasks: ClickUpTask[] }) {
    // A setup problem is the owner's to fix, and retrying cannot help: 422, with the reason in words.
    if (!config.n8n.webhookUrl || !config.n8n.webhookSecret) throw new UnprocessableEntityException('N8N_WEBHOOK_URL and N8N_WEBHOOK_SECRET are not set');
    if (!config.n8n.clickupListId) throw new UnprocessableEntityException('CLICKUP_LIST_ID is not set');
    const workspaceId = await this.actions.workspaceOf(a.runId);
    const key = clickUpKey(a.runId, a.stepId ?? 'none', a.tasks);
    if (!a.approvalId && (await this.actions.needsApproval('clickup.create_tasks', key, workspaceId))) return { status: 'needs_approval' as const };
    const out = await this.createClickUpTasks(key, a.tasks, { workspaceId, runId: a.runId, stepId: a.stepId, approvalId: a.approvalId });
    const failed = out.results.filter((r) => !r.ok);
    return {
      status: out.complete ? ('done' as const) : ('partial' as const),
      listId: config.n8n.clickupListId,
      results: out.results,
      error: failed.length ? `${failed.length} of ${out.results.length} tasks failed. First: ${failed[0].ref}: ${failed[0].error}` : undefined,
    };
  }
}
