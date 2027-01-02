import { Module } from '@nestjs/common';
import { CompetitorsController } from './competitors.controller.js';
import { LikedVideosController } from './liked-videos.controller.js';
import { YouTubeService } from './youtube.service.js';

@Module({ controllers: [CompetitorsController, LikedVideosController], providers: [YouTubeService], exports: [YouTubeService] })
export class YouTubeModule {}
