import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { Idempotency } from '../queue/idempotency.js';
import { ApprovalsRepository } from './approvals.repository.js';
import { decisionSchema, listApprovalsQuery, type Decision, type ListApprovalsQuery } from './approvals.schema.js';
import { ApprovalsService } from './approvals.service.js';

@Controller('approvals')
export class ApprovalsController {
  constructor(
    private readonly approvals: ApprovalsRepository,
    private readonly service: ApprovalsService,
    private readonly idempotency: Idempotency,
  ) {}

  @Get()
  list(@Query({ schema: listApprovalsQuery }) query: ListApprovalsQuery) {
    return this.approvals.list(query);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.service.get(id);
  }

  @Post(':id/decision')
  @HttpCode(200)
  decide(@Param('id', UuidPipe) id: string, @Body({ schema: decisionSchema }) body: Decision, @Headers('idempotency-key') key?: string) {
    // The id is part of the scope, so one key can't replay another approval's decision.
    return this.idempotency.run(`decision:${id}`, key, () => this.service.decide(id, body));
  }
}
