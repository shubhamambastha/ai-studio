import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { validationFailed } from '../errors/errors.js';
import { AgentsRepository } from '../agents/agents.repository.js';
import { agentIssues } from '../pipelines/compile.js';
import { PipelinesRepository } from '../pipelines/pipelines.repository.js';
import { InjectRunsQueue } from '../queue/tokens.js';
import { artifactFields, parseRunInput, toUnits } from './input.js';
import { RunsRepository } from './runs.repository.js';
import type { ListRunsQuery, StartRun } from './runs.schema.js';

@Injectable()
export class RunsService {
  constructor(
    private readonly runs: RunsRepository,
    private readonly pipelines: PipelinesRepository,
    private readonly agents: AgentsRepository,
    @InjectRunsQueue() private readonly queue: Queue,
  ) {}

  /** Creates the run as `queued`, with thread_id = run id, then enqueues a `start` job for the worker. */
  async start(body: StartRun) {
    const pipeline = await this.pipelines.get(body.pipelineId);
    if (!pipeline) {
      throw new BadRequestException({ code: 'PIPELINE_NOT_FOUND', message: 'The pipeline does not exist.', fields: { pipelineId: 'No such pipeline' } });
    }
    const parsed = parseRunInput(pipeline.inputSchema, body.input);
    if (!parsed.ok) throw validationFailed(parsed.issues, 'RUN_INPUT_INVALID', 'The input does not match the pipeline.');
    const input = await this.withArtifacts(pipeline.inputSchema, parsed.value);

    const budgetUsd = body.budgetUsd ?? config.defaultRunBudgetUsd;
    if (toUnits(budgetUsd) <= 0 || toUnits(budgetUsd) > toUnits(config.maxRunBudgetUsd)) {
      throw new BadRequestException({
        code: 'RUN_BUDGET_INVALID',
        message: `The budget must be above 0 and at most ${config.maxRunBudgetUsd} dollars.`,
        fields: { budgetUsd: `Between 0 and ${config.maxRunBudgetUsd}` },
      });
    }

    const id = randomUUID();
    // The agents as they are now stay with the run: later edits apply to new runs only.
    const agentSnapshot = await this.agents.snapshot(pipeline.workspaceId);
    const broken = pipeline.steps ? agentIssues(pipeline.steps, agentSnapshot) : [];
    if (broken.length) throw new BadRequestException({ code: 'PIPELINE_AGENT_UNAVAILABLE', message: `${broken[0].message} Edit the pipeline or the agent, then start again.` });
    await this.runs.insert({ id, pipelineId: pipeline.id, workspaceId: pipeline.workspaceId, input, budgetUsd, agentSnapshot });
    try {
      // jobId makes a repeated enqueue of the same run a no-op.
      await this.queue.add('start', { runId: id }, { jobId: `start-${id}` });
    } catch {
      // Without a job nothing would ever start this run, so don't leave it queued.
      await this.runs.markFailed(id, 'The run could not be queued.');
      throw new ServiceUnavailableException({ code: 'QUEUE_UNAVAILABLE', message: 'The run could not be queued. Try again shortly.' });
    }
    return this.runs.get(id);
  }

  /**
   * Refuses an input that names a missing, wrong or unapproved artifact. The artifact's title is saved as the run's `topic`,
   * so lists, approvals and drafts say what the run is about, as they do for a run started from a topic.
   */
  private async withArtifacts(inputSchema: object, input: Record<string, unknown>) {
    let topic: string | null = null;
    for (const { name, kind } of artifactFields(inputSchema)) {
      if (input[name] === undefined) continue; // optional, and left out
      const art = await this.runs.artifact(input[name] as string);
      const why = !art || art.kind !== kind ? `No such ${kind}.` : !art.approved ? `This ${kind} is not approved yet.` : '';
      if (why) throw validationFailed([{ message: why, path: ['input', name] }], 'RUN_INPUT_INVALID', why);
      topic ??= art!.title;
    }
    return topic === null ? input : { topic, ...input };
  }

  async list(q: ListRunsQuery) {
    let after: { ts: string; id: string } | undefined;
    if (q.cursor) {
      try {
        const [ts, id] = JSON.parse(Buffer.from(q.cursor, 'base64url').toString());
        if (typeof ts !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(ts)) || !/^[0-9a-f-]{36}$/.test(id)) throw new Error();
        after = { ts, id };
      } catch {
        throw validationFailed([{ message: 'Not a cursor from this API', path: ['cursor'] }]);
      }
    }
    return this.runs.list({ workspaceId: q.workspaceId, status: q.status, limit: q.limit, after });
  }

  async get(id: string) {
    const run = await this.runs.get(id);
    if (!run) throw new NotFoundException('Run not found');
    return run;
  }

  /** Asks the worker to stop the run: sets `cancel_requested` and enqueues `cancel` (worker/src/queue.ts). */
  async cancel(id: string) {
    const { newly } = await this.runs.cancel(id);
    try {
      await this.queue.add('cancel', { runId: id }, { jobId: `cancel-${id}` }); // asking twice is a no-op
    } catch {
      if (newly) await this.runs.uncancel(id);
      throw new ServiceUnavailableException({ code: 'QUEUE_UNAVAILABLE', message: 'The cancel request could not be queued, so it was not saved. Try again shortly.' });
    }
    return this.get(id);
  }

  /** Retries the step a failed run stopped at. Earlier steps and their outputs stay as they are. */
  async retryStep(id: string, stepId: string) {
    const { error } = await this.runs.retryStep(id, stepId);
    try {
      await this.queue.add('retry-step', { runId: id });
    } catch {
      await this.runs.unretry(id, stepId, error);
      throw new ServiceUnavailableException({ code: 'QUEUE_UNAVAILABLE', message: 'The retry could not be queued, so it was not started. Try again shortly.' });
    }
    return this.get(id);
  }
}
