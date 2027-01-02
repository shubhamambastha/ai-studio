import { Body, Controller, Get, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { DRIVE, IntegrationsService } from '../integrations/integrations.service.js';
import * as ih from '../integrations/integrations.schema.js';
import { N8nService } from '../n8n/n8n.service.js';
import { YouTubeService } from '../youtube/youtube.service.js';
import { RunEvents } from './events.js';
import { Internal } from './internal.decorator.js';
import { InternalRepository } from './internal.repository.js';
import * as s from './internal.schema.js';

// The worker's only door to product data (docs/build/04-langgraph-worker.md, "Contract with part 2").
// Calls that return nothing answer 204, which is what the worker's HTTP client expects.
@Internal()
@Controller('internal')
export class InternalController {
  constructor(
    private readonly repo: InternalRepository,
    private readonly events: RunEvents,
    private readonly n8n: N8nService,
    private readonly integrations: IntegrationsService,
    private readonly youtube: YouTubeService,
  ) {}

  @Get('runs/:id/context')
  context(@Param('id', UuidPipe) id: string) {
    return this.repo.context(id);
  }

  @Get('runs/:id/flags')
  flags(@Param('id', UuidPipe) id: string) {
    return this.repo.flags(id);
  }

  @Get('runs')
  runs(@Query({ schema: s.runIdQuery }) q: { status?: string }) {
    return this.repo.runIdsWithStatus(q.status ?? 'running');
  }

  @Post('runs/:id/status')
  @HttpCode(204)
  setStatus(@Param('id', UuidPipe) id: string, @Body({ schema: s.setRunStatus }) body: s.SetRunStatus) {
    return this.repo.setRunStatus(id, body);
  }

  @Post('steps')
  upsertStep(@Body({ schema: s.upsertStep }) body: s.UpsertStep) {
    return this.repo.upsertStep(body);
  }

  @Patch('steps/:id')
  @HttpCode(204)
  patchStep(@Param('id', UuidPipe) id: string, @Body({ schema: s.patchStep }) body: s.PatchStep) {
    return this.repo.patchStep(id, body);
  }

  @Post('artifacts')
  saveArtifact(@Body({ schema: s.saveArtifact }) body: s.SaveArtifact) {
    return this.repo.saveArtifact(body);
  }

  @Get('artifacts/:id')
  getArtifact(@Param('id', UuidPipe) id: string) {
    return this.repo.getArtifact(id);
  }

  @Patch('artifacts/:id')
  @HttpCode(204)
  approveArtifact(@Param('id', UuidPipe) id: string, @Body({ schema: s.approveArtifact }) body: { approved: true }) {
    return this.repo.approveArtifact(id, body.approved);
  }

  @Post('approvals')
  openApproval(@Body({ schema: s.openApproval }) body: s.OpenApproval) {
    return this.repo.openApproval(body);
  }

  @Post('model-calls')
  @HttpCode(204)
  modelCall(@Body({ schema: s.modelCall }) body: s.ModelCall) {
    return this.repo.recordModelCall(body);
  }

  @Post('tool-calls')
  @HttpCode(204)
  toolCall(@Body({ schema: s.toolCall }) body: s.ToolCall) {
    return this.repo.recordToolCall(body);
  }

  @Post('events')
  @HttpCode(204)
  event(@Body({ schema: s.event }) body: s.RunEvent) {
    return this.events.publish(body);
  }

  // Part 6 and 8. The worker's ClickUp step, the media worker's asset rows, and the health of a connected account.
  @Post('clickup/tasks')
  @HttpCode(200)
  clickup(@Body({ schema: s.clickupTasks }) body: s.ClickupTasks) {
    return this.n8n.createForRun(body);
  }

  /** The agents' `youtube_read`. The key and the cache are here, so the page and the agents share both. */
  @Post('youtube/read')
  @HttpCode(200)
  youtubeRead(@Body({ schema: s.youtubeRead }) body: s.YouTubeRead) {
    return this.youtube.readForRun(body.runId, body.input);
  }

  /** The agents' `vidiq_keywords` and `vidiq_outliers`. The key, the cache and the run's credit budget are here. */
  @Post('vidiq/read')
  @HttpCode(200)
  vidiqRead(@Body({ schema: s.vidiqReadBody }) body: s.VidiqRead) {
    return this.integrations.readVidiq(body.runId, body.input);
  }

  @Post('assets')
  registerAsset(@Body({ schema: s.registerAsset }) body: s.RegisterAsset) {
    return this.repo.registerAsset(body);
  }

  @Post('integrations/:provider/health')
  @HttpCode(204)
  async integrationHealth(@Param('provider') provider: string, @Body({ schema: ih.integrationHealth }) body: ih.IntegrationHealth) {
    if (provider !== DRIVE) throw new NotFoundException('Integration not found');
    await this.integrations.setHealth(DRIVE, body.health, body.reason);
  }
}
