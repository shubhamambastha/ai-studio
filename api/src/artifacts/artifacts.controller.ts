import { Controller, Get, Param, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { ArtifactsRepository } from './artifacts.repository.js';
import { listArtifactsQuery, type ListArtifactsQuery } from './artifacts.schema.js';

// Read-only for the owner. Artifacts are written by the worker through /internal/artifacts.
@Controller('artifacts')
export class ArtifactsController {
  constructor(private readonly artifacts: ArtifactsRepository) {}

  @Get()
  list(@Query({ schema: listArtifactsQuery }) query: ListArtifactsQuery) {
    return this.artifacts.list(query);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.artifacts.get(id);
  }
}
