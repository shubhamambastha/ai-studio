import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { PipelinesModule } from '../pipelines/pipelines.module.js';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesRepository } from './workspaces.repository.js';

@Module({ imports: [AgentsModule, PipelinesModule], controllers: [WorkspacesController], providers: [WorkspacesRepository] })
export class WorkspacesModule {}
