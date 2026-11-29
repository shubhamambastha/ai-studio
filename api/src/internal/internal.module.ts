import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { N8nModule } from '../n8n/n8n.module.js';
import { RunEvents } from './events.js';
import { InternalController } from './internal.controller.js';
import { InternalRepository } from './internal.repository.js';

@Module({ imports: [AgentsModule, N8nModule, IntegrationsModule], controllers: [InternalController], providers: [InternalRepository, RunEvents] })
export class InternalModule {}
