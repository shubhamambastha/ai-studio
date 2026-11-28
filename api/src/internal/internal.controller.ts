import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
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
}
