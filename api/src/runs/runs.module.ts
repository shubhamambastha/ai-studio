import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { PipelinesModule } from '../pipelines/pipelines.module.js';
import { RunsController } from './runs.controller.js';
import { RunsRepository } from './runs.repository.js';
import { RunsService } from './runs.service.js';

@Module({ imports: [AgentsModule, PipelinesModule], controllers: [RunsController], providers: [RunsRepository, RunsService] })
export class RunsModule {}
