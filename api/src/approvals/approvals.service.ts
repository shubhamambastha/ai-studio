import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { InjectRunsQueue } from '../queue/tokens.js';
import { ApprovalsRepository } from './approvals.repository.js';
import type { Decision } from './approvals.schema.js';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly approvals: ApprovalsRepository,
    @InjectRunsQueue() private readonly queue: Queue,
  ) {}

  /** Records the decision, writes the audit event, and enqueues `resume` for the worker (worker/src/queue.ts). */
  async decide(id: string, d: Decision) {
    const { runId, previousRunStatus } = await this.approvals.decide(id, d);
    try {
      // The job id makes a repeated enqueue of the same decision a no-op. The approval id lets the worker drop a
      // re-delivered job whose gate was already answered (worker/src/runner.ts, resume).
      await this.queue.add('resume', { runId, approvalId: id, decision: { decision: d.decision, note: d.note, choice: d.choice } }, { jobId: `resume-${id}` });
    } catch {
      await this.approvals.revert(id, runId, previousRunStatus);
      throw new ServiceUnavailableException({ code: 'QUEUE_UNAVAILABLE', message: 'The decision could not be queued, so it was not saved. Try again shortly.' });
    }
    const a = await this.approvals.get(id);
    return { id: a.id, decision: a.decision, note: a.note, choice: a.choice, decidedAt: a.decidedAt, run: { id: runId, status: a.runStatus } };
  }

  async get(id: string) {
    const a = await this.approvals.get(id);
    if (!a) throw new NotFoundException('Approval not found');
    return a;
  }
}
