import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { RunEvents } from './events.js';
import { InternalController } from './internal.controller.js';
import { InternalRepository } from './internal.repository.js';

@Module({ imports: [AgentsModule], controllers: [InternalController], providers: [InternalRepository, RunEvents] })
export class InternalModule {}
