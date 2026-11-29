import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { PipelinesModule } from '../pipelines/pipelines.module.js';
import { RunEventsController } from './run-events.controller.js';
import { RunEventStream } from './run-events.stream.js';
import { RunsController } from './runs.controller.js';
import { RunsRepository } from './runs.repository.js';
import { RunsService } from './runs.service.js';

@Module({ imports: [AgentsModule, PipelinesModule], controllers: [RunsController, RunEventsController], providers: [RunsRepository, RunsService, RunEventStream] })
export class RunsModule {}
