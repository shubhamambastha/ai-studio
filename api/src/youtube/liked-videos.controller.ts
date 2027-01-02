import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { addLikedVideo, editLikedVideo, scopeQuery, type AddLikedVideo, type EditLikedVideo } from './competitors.schema.js';
import { YouTubeService } from './youtube.service.js';

// Single videos the owner likes, kept with a note to make ideas from later.
@Controller('liked-videos')
export class LikedVideosController {
  constructor(private readonly youtube: YouTubeService) {}

  @Get()
  list(@Query({ schema: scopeQuery }) q: { workspaceId: string }) {
    return this.youtube.liked(q.workspaceId);
  }

  @Post()
  add(@Body({ schema: addLikedVideo }) body: AddLikedVideo) {
    return this.youtube.like(body);
  }

  @Patch(':id')
  edit(@Param('id', UuidPipe) id: string, @Body({ schema: editLikedVideo }) body: EditLikedVideo) {
    return this.youtube.editLiked(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', UuidPipe) id: string, @Query({ schema: scopeQuery }) q: { workspaceId: string }) {
    return this.youtube.unlike(id, q.workspaceId);
  }
}
