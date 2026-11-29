import { Controller, Get, Param, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { byRunQuery } from './executions.schema.js';
import { ExecutionsRepository } from './executions.repository.js';

// Read-only views for debugging a run and checking its cost (OB-01 to OB-04).
@Controller()
export class ExecutionsController {
  constructor(private readonly executions: ExecutionsRepository) {}

  @Get('executions')
  list(@Query({ schema: byRunQuery }) q: { runId: string }) {
    return this.executions.list(q.runId);
  }

  @Get('executions/:id')
  get(@Param('id', UuidPipe) id: string) {
    return this.executions.get(id);
  }

  @Get('model-calls')
  modelCalls(@Query({ schema: byRunQuery }) q: { runId: string }) {
    return this.executions.modelCalls(q.runId);
  }
}
