import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { PipelinesController } from './pipelines.controller.js';
import { PipelinesRepository } from './pipelines.repository.js';
import { PipelinesService } from './pipelines.service.js';

@Module({ imports: [AgentsModule], controllers: [PipelinesController], providers: [PipelinesRepository, PipelinesService], exports: [PipelinesRepository] })
export class PipelinesModule {}
