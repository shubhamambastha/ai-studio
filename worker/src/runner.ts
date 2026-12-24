import { Command, type BaseCheckpointSaver } from '@langchain/langgraph';
import type { InternalApi } from './api.js';
import { LlmError } from './llm/index.js';
import { buildPipeline, type PipelineDef, type PipelineDeps, type RunStateT } from './pipeline.js';
import { CancelledError, type Decision, type RunContext } from './types.js';

type Graph = ReturnType<typeof buildPipeline>;

/**
 * Starts, resumes, retries and cancels runs. One graph per built-in pipeline, thread id = run id.
 * The graph holds the position; the API holds the record. A run's status is set here, after the graph stops.
 */
export class Runner {
  private graphs = new Map<string, Graph>();
  private cancelled = new Set<string>(); // cancel jobs seen by this process
  private executing = new Set<string>();
  private queue = new Map<string, Promise<unknown>>(); // per-run chain: a resume never overlaps its start

  constructor(
    private api: InternalApi,
    private checkpointer: BaseCheckpointSaver,
    private pipelines: Record<string, PipelineDef>,
    private deps: Omit<PipelineDeps, 'api' | 'isCancelled'>,
  ) {}

  private build(def: PipelineDef): Graph {
    return buildPipeline(def, { ...this.deps, api: this.api, isCancelled: (id) => this.cancelled.has(id) }, this.checkpointer);
  }

  private graph(p: RunContext['pipeline']): Graph {
    // Built in the app: the items come with the run, at its version. Not kept, because a name is unique only inside its workspace.
    if (p.items) return this.build({ name: p.name, version: p.version, items: p.items });
    let g = this.graphs.get(p.name);
    if (!g) {
      const def = this.pipelines[p.name];
      if (!def) throw new Error(`No pipeline named "${p.name}"`);
      g = this.build(def);
      this.graphs.set(p.name, g);
    }
    return g;
  }

  /** Serialise work on one run. A failure in one job does not block the next. */
  private serial<T>(runId: string, fn: () => Promise<T>): Promise<T> {
    const p = (this.queue.get(runId) ?? Promise.resolve()).catch(() => {}).then(fn);
    this.queue.set(runId, p);
    return p.finally(() => this.queue.get(runId) === p && this.queue.delete(runId));
  }

  start(runId: string) {
    return this.serial(runId, async () => {
      const ctx = await this.api.getContext(runId);
      const flags = await this.api.getRunFlags(runId);
      const init: Partial<RunStateT> = {
        runId,
        workspaceId: ctx.workspaceId,
        pipelineVersion: ctx.pipeline.version,
        input: ctx.input,
        budget: { limitUsd: ctx.budgetUsd, spentUsd: flags.spentUsd },
      };
      // A `start` job the queue delivers again (a worker died holding it) must continue the thread, not begin it again.
      const existing = await this.graph(ctx.pipeline).getState({ configurable: { thread_id: runId } });
      await this.execute(runId, ctx.pipeline, existing.values?.runId === runId ? null : init);
    });
  }

  /**
   * `approvalId` is the approval this decision answers. A queue can deliver a job twice (a worker died holding it), and a
   * decision for a gate that was already answered must not answer the next gate, so it is dropped unless the thread is
   * waiting on exactly that approval. Jobs without an id are applied as before.
   */
  resume(runId: string, decision: Decision, approvalId?: string) {
    return this.serial(runId, async () => {
      const ctx = await this.api.getContext(runId);
      if (approvalId) {
        const snap = await this.graph(ctx.pipeline).getState({ configurable: { thread_id: runId } });
        const waiting = snap.tasks.flatMap((t: { interrupts: { value?: { approvalId?: string } }[] }) => t.interrupts.map((i) => i.value?.approvalId));
        if (!waiting.includes(approvalId)) return void process.stderr.write(JSON.stringify({ evt: 'stale_resume_dropped', runId, approvalId }) + '\n');
      }
      await this.api.postEvent({ runId, type: 'approval.decided', data: decision }).catch(() => {});
      await this.execute(runId, ctx.pipeline, new Command({ resume: decision }));
    });
  }

  /** Re-run a failed step only. The checkpoint sits just before it, so earlier steps are not run again. */
  retryStep(runId: string) {
    return this.serial(runId, async () => this.execute(runId, (await this.api.getContext(runId)).pipeline, null));
  }

  /** Re-queue runs still marked `running`. Each continues from its last checkpoint. */
  async recover() {
    const ids = await this.api.listRunningRuns();
    await Promise.all(ids.map((id) => this.retryStep(id)));
    return ids;
  }

  cancel(runId: string) {
    if (this.executing.has(runId)) {
      this.cancelled.add(runId); // the graph stops at its next check
      return Promise.resolve();
    }
    return this.api.setRunStatus(runId, 'cancelled'); // a run waiting at a gate has no process to stop
  }

  private async execute(runId: string, pipeline: RunContext['pipeline'], input: Partial<RunStateT> | Command | null) {
    const graph = this.graph(pipeline);
    const cfg = { configurable: { thread_id: runId } };
    this.executing.add(runId);
    try {
      await this.api.setRunStatus(runId, 'running');
      await this.api.postEvent({ runId, type: 'run.status_changed', data: { status: 'running' } }).catch(() => {});
      const res = (await graph.invoke(input as never, cfg)) as { __interrupt__?: unknown[] };
      const snap = await graph.getState(cfg);
      // A second interrupt in the same node (the forced choice) leaves `next` empty, so look at the interrupts themselves.
      const paused = (res.__interrupt__?.length ?? 0) > 0 || snap.next.length > 0 || snap.tasks.some((t: { interrupts: unknown[] }) => t.interrupts.length > 0);
      if (paused) return void (await this.status(runId, 'waiting_approval'));
      await this.status(runId, snap.values.outcome === 'cancelled' ? 'cancelled' : 'done');
    } catch (e) {
      if (e instanceof CancelledError) return void (await this.status(runId, 'cancelled'));
      const budget = e instanceof LlmError && e.errorClass === 'budget';
      const error = e instanceof Error ? e.message : String(e);
      await this.api.setRunStatus(runId, 'failed', { error, reason: budget ? 'budget' : 'error' });
      await this.api.postEvent({ runId, type: 'run.failed', data: { reason: budget ? 'budget' : 'error', error } }).catch(() => {});
    } finally {
      this.executing.delete(runId);
      this.cancelled.delete(runId);
    }
  }

  private async status(runId: string, status: 'waiting_approval' | 'done' | 'cancelled') {
    await this.api.setRunStatus(runId, status);
    await this.api.postEvent({ runId, type: 'run.status_changed', data: { status } }).catch(() => {});
  }
}
