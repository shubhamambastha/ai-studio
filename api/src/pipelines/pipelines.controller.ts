import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { PipelinesRepository } from './pipelines.repository.js';

const listQuery = z.object({ workspaceId: z.uuid().optional() });

@Controller('pipelines')
export class PipelinesController {
  constructor(private readonly pipelines: PipelinesRepository) {}

  @Get()
  list(@Query({ schema: listQuery }) query: { workspaceId?: string }) {
    return this.pipelines.list(query.workspaceId);
  }

  @Get(':id')
  async get(@Param('id', UuidPipe) id: string) {
    const pipeline = await this.pipelines.get(id);
    if (!pipeline) throw new NotFoundException('Pipeline not found');
    return pipeline;
  }
}
