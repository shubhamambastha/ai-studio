import { Controller, Get, Query } from '@nestjs/common';
import { AuditRepository } from './audit.repository.js';
import { listAuditQuery, type ListAuditQuery } from './audit.schema.js';

@Controller('audit-events')
export class AuditController {
  constructor(private readonly audit: AuditRepository) {}

  @Get()
  list(@Query({ schema: listAuditQuery }) query: ListAuditQuery) {
    return this.audit.list(query);
  }
}
