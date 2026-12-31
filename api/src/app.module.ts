import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AgentsModule } from './agents/agents.module.js';
import { ApprovalsModule } from './approvals/approvals.module.js';
import { AuditModule } from './audit/audit.module.js';
import { ArtifactsModule } from './artifacts/artifacts.module.js';
import { AssetsModule } from './assets/assets.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DbModule } from './db/db.module.js';
import { ErrorFilter } from './errors/errors.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { N8nModule } from './n8n/n8n.module.js';
import { HealthController } from './health/health.controller.js';
import { QueueModule } from './queue/queue.module.js';
import { RunsModule } from './runs/runs.module.js';
import { ExecutionsModule } from './executions/executions.module.js';
import { InternalModule } from './internal/internal.module.js';
import { MemoriesModule } from './memories/memories.module.js';
import { PipelinesModule } from './pipelines/pipelines.module.js';
import { SettingsController } from './settings/settings.controller.js';
import { YouTubeModule } from './youtube/youtube.module.js';
import { WorkspacesModule } from './workspaces/workspaces.module.js';

@Module({ imports: [DbModule, AuthModule, WorkspacesModule, AgentsModule, PipelinesModule, QueueModule, RunsModule, ApprovalsModule, ArtifactsModule, AssetsModule, AuditModule, ExecutionsModule, MemoriesModule, InternalModule, N8nModule, IntegrationsModule, YouTubeModule], controllers: [HealthController, SettingsController],
  providers: [{ provide: APP_FILTER, useClass: ErrorFilter }],
})
export class AppModule {}
