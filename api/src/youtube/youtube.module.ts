import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { AnalyticsController } from './analytics.controller.js';
import { CompetitorsController } from './competitors.controller.js';
import { LikedVideosController } from './liked-videos.controller.js';
import { YouTubeService } from './youtube.service.js';

@Module({ imports: [IntegrationsModule], controllers: [AnalyticsController, CompetitorsController, LikedVideosController], providers: [YouTubeService], exports: [YouTubeService] })
export class YouTubeModule {}
