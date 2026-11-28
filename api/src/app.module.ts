import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { WorkspacesModule } from './workspaces/workspaces.module.js';

@Module({ imports: [DbModule, WorkspacesModule], controllers: [HealthController] })
export class AppModule {}
