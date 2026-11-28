import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { WorkspacesModule } from './workspaces/workspaces.module.js';

@Module({ imports: [DbModule, AuthModule, WorkspacesModule], controllers: [HealthController] })
export class AppModule {}
