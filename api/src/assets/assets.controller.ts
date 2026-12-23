import { Controller, Get, Query } from '@nestjs/common';
import { AssetsRepository } from './assets.repository.js';
import { listAssetsQuery, type ListAssetsQuery } from './assets.schema.js';

// Read-only for the owner. Assets are recorded by the media worker through /internal/assets.
@Controller('assets')
export class AssetsController {
  constructor(private readonly assets: AssetsRepository) {}

  @Get()
  list(@Query({ schema: listAssetsQuery }) query: ListAssetsQuery) {
    return this.assets.list(query);
  }
}
