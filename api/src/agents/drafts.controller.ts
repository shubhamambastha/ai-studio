import { BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Post, ServiceUnavailableException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { InjectAgentDraftsQueue } from '../queue/tokens.js';
import { AgentsRepository } from './agents.repository.js';
import { draftAgentSchema, type DraftAgent } from './agents.schema.js';
import { ModelRegistry } from './registry.js';

// "Create with AI". The worker makes the call, because only it has the provider keys (worker/src/draft.ts), and the page
// polls for the answer. Nothing is saved here: the owner reviews the draft in the form and creates the agent from there.
@Controller('agents/drafts')
export class AgentDraftsController {
  private readonly registry = new ModelRegistry();

  constructor(
    private readonly agents: AgentsRepository,
    @InjectAgentDraftsQueue() private readonly queue: Queue,
  ) {}

  @Post()
  @HttpCode(202)
  async start(@Body({ schema: draftAgentSchema }) body: DraftAgent) {
    if (!config.configuredProviders.has('openrouter')) {
      throw new BadRequestException({ code: 'AGENT_PROVIDER_NOT_CONFIGURED', message: 'OPENROUTER_API_KEY is not set, so AI cannot draft an agent.' });
    }
    const context = await this.agents.draftContext(body.workspaceId);
    if (!context) {
      throw new BadRequestException({ code: 'WORKSPACE_NOT_FOUND', message: 'The workspace does not exist.', fields: { workspaceId: 'No such workspace' } });
    }
    const model = context.model ?? this.registry.list('openrouter')[0].model;
    const id = randomUUID();
    try {
      await this.queue.add('draft', { ...context, description: body.description, model }, { jobId: id });
    } catch {
      throw new ServiceUnavailableException({ code: 'QUEUE_UNAVAILABLE', message: 'The draft could not be queued. Try again shortly.' });
    }
    return { id };
  }

  @Get(':id')
  async get(@Param('id', UuidPipe) id: string) {
    const job = await this.queue.getJob(id);
    if (!job) throw new NotFoundException('Draft not found');
    const state = await job.getState();
    // Read again once it has ended: the first read may be from before the result was stored.
    const ended = state === 'completed' || state === 'failed' ? await this.queue.getJob(id) : undefined;
    if (state === 'completed') return { status: 'done', draft: { ...ended?.returnvalue, provider: 'openrouter', model: job.data.model } };
    if (state === 'failed') return { status: 'failed', error: ended?.failedReason || 'The draft failed.' };
    return { status: 'pending' };
  }
}
