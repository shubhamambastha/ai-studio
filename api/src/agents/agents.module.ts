import { Module } from '@nestjs/common';
import { AgentsController } from './agents.controller.js';
import { AgentsRepository } from './agents.repository.js';
import { AgentsService } from './agents.service.js';
import { AgentDraftsController } from './drafts.controller.js';
import { ModelsController } from './models.controller.js';

@Module({ controllers: [AgentsController, AgentDraftsController, ModelsController], providers: [AgentsRepository, AgentsService], exports: [AgentsRepository] })
export class AgentsModule {}
