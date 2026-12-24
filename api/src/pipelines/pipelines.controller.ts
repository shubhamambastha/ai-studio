import { Body, Controller, Get, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { PipelinesRepository } from './pipelines.repository.js';
import { createPipelineSchema, updatePipelineSchema, type CreatePipeline, type UpdatePipeline } from './pipelines.schema.js';
import { PipelinesService } from './pipelines.service.js';

const listQuery = z.object({ workspaceId: z.uuid().optional() });

@Controller('pipelines')
export class PipelinesController {
  constructor(
    private readonly pipelines: PipelinesRepository,
    private readonly service: PipelinesService,
  ) {}

  @Get()
  list(@Query({ schema: listQuery }) query: { workspaceId?: string }) {
    return this.pipelines.list(query.workspaceId);
  }

  @Post()
  create(@Body({ schema: createPipelineSchema }) body: CreatePipeline) {
    return this.service.create(body);
  }

  /** Returns the new version, which has its own id. */
  @Put(':id')
  update(@Param('id', UuidPipe) id: string, @Body({ schema: updatePipelineSchema }) body: UpdatePipeline) {
    return this.service.update(id, body);
  }

  @Get(':id')
  async get(@Param('id', UuidPipe) id: string) {
    const pipeline = await this.pipelines.get(id);
    if (!pipeline) throw new NotFoundException('Pipeline not found');
    return pipeline;
  }
}
