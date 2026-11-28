import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { Idempotency } from '../queue/idempotency.js';
import { listRunsQuery, startRunSchema, type ListRunsQuery, type StartRun } from './runs.schema.js';
import { RunsService } from './runs.service.js';

@Controller('runs')
export class RunsController {
  constructor(
    private readonly runs: RunsService,
    private readonly idempotency: Idempotency,
  ) {}

  @Post()
  start(@Body({ schema: startRunSchema }) body: StartRun, @Headers('idempotency-key') key?: string) {
    return this.idempotency.run('runs', key, () => this.runs.start(body));
  }

  @Get()
  list(@Query({ schema: listRunsQuery }) query: ListRunsQuery) {
    return this.runs.list(query);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.runs.get(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', UuidPipe) id: string) {
    return this.runs.cancel(id);
  }

  @Post(':id/steps/:stepId/retry')
  @HttpCode(200)
  retryStep(@Param('id', UuidPipe) id: string, @Param('stepId', UuidPipe) stepId: string) {
    return this.runs.retryStep(id, stepId);
  }
}
