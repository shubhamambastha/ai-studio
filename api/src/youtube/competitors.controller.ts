import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { addCompetitor, scopeQuery, searchQuery, type AddCompetitor } from './competitors.schema.js';
import { YouTubeService } from './youtube.service.js';

// The channels the owner follows for ideas: rivals and channels they admire, in one list.
@Controller('competitors')
export class CompetitorsController {
  constructor(private readonly youtube: YouTubeService) {}

  @Get()
  list(@Query({ schema: scopeQuery }) q: { workspaceId: string }) {
    return this.youtube.list(q.workspaceId);
  }

  @Get('search')
  search(@Query({ schema: searchQuery }) q: { q: string }) {
    return this.youtube.search(q.q);
  }

  @Post()
  add(@Body({ schema: addCompetitor }) body: AddCompetitor) {
    return this.youtube.add(body);
  }

  @Post('refresh')
  @HttpCode(204)
  refresh(@Body({ schema: scopeQuery }) body: { workspaceId: string }) {
    return this.youtube.refreshAll(body.workspaceId);
  }

  @Get(':id/videos')
  videos(@Param('id', UuidPipe) id: string, @Query({ schema: scopeQuery }) q: { workspaceId: string }) {
    return this.youtube.videos(id, q.workspaceId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', UuidPipe) id: string, @Query({ schema: scopeQuery }) q: { workspaceId: string }) {
    return this.youtube.remove(id, q.workspaceId);
  }
}
