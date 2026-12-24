import { Module } from '@nestjs/common';
import { CompetitorsController } from './competitors.controller.js';
import { YouTubeService } from './youtube.service.js';

@Module({ controllers: [CompetitorsController], providers: [YouTubeService], exports: [YouTubeService] })
export class YouTubeModule {}
