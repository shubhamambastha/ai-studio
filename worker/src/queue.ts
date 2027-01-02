import { Worker } from 'bullmq';
import type { InternalApi } from './api.js';
import { draftAgent, type DraftJob } from './draft.js';
import type { Runner } from './runner.js';
import type { Decision } from './types.js';

/** Jobs on the `runs` queue, as the API enqueues them. */
export type RunJob =
  | { name: 'start'; data: { runId: string } }
  | { name: 'resume'; data: { runId: string; approvalId?: string; decision: Decision } }
  | { name: 'retry-step'; data: { runId: string } }
  | { name: 'cancel'; data: { runId: string } };

export function redisConnection(url: string) {
  const u = new URL(url);
  return { host: u.hostname, port: Number(u.port || 6379), username: u.username || undefined, password: decodeURIComponent(u.password) || undefined, maxRetriesPerRequest: null };
}

export function startConsumer(redisUrl: string, runner: Runner, concurrency = 2) {
  // ponytail: one process, `concurrency` runs at once. Add worker processes when the queue backs up.
  return new Worker(
    'runs',
    async (job) => {
      const j = job as unknown as RunJob;
      switch (j.name) {
        case 'start': return void (await runner.start(j.data.runId));
        case 'resume': return void (await runner.resume(j.data.runId, j.data.decision, j.data.approvalId));
        case 'retry-step': return void (await runner.retryStep(j.data.runId));
        case 'cancel': return void (await runner.cancel(j.data.runId));
        default: throw new Error(`Unknown job: ${(job as { name: string }).name}`);
      }
    },
    { connection: redisConnection(redisUrl), concurrency },
  );
}

/** Agent drafts have their own queue: the owner is waiting on the page, so a draft must not wait behind long runs. */
export function startDraftConsumer(redisUrl: string, api: InternalApi) {
  return new Worker<DraftJob>('agent-drafts', (job) => draftAgent(job.data, api), { connection: redisConnection(redisUrl), concurrency: 2 });
}
