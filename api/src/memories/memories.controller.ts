import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { MemoriesRepository } from './memories.repository.js';
import {
  createMemorySchema, listMemoriesQuery, scopeQuery, updateMemorySchema,
  type CreateMemory, type ListMemoriesQuery, type UpdateMemory,
} from './memories.schema.js';

@Controller('memories')
export class MemoriesController {
  constructor(private readonly memories: MemoriesRepository) {}

  @Get()
  list(@Query({ schema: listMemoriesQuery }) query: ListMemoriesQuery) {
    return this.memories.list(query);
  }

  @Post()
  create(@Body({ schema: createMemorySchema }) body: CreateMemory) {
    return this.memories.create(body);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string, @Query({ schema: scopeQuery }) q: { workspaceId: string }) {
    return this.memories.get(id, q.workspaceId);
  }

  @Patch(':id')
  update(@Param('id', UuidPipe) id: string, @Query({ schema: scopeQuery }) q: { workspaceId: string }, @Body({ schema: updateMemorySchema }) body: UpdateMemory) {
    return this.memories.update(id, q.workspaceId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', UuidPipe) id: string, @Query({ schema: scopeQuery }) q: { workspaceId: string }) {
    return this.memories.remove(id, q.workspaceId);
  }
}
