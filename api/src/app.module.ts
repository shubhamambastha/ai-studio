import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { DbModule } from './db/db.module.js';
import { ErrorFilter } from './errors/errors.js';
import { HealthController } from './health/health.controller.js';
import { WorkspacesModule } from './workspaces/workspaces.module.js';

@Module({ imports: [DbModule, AuthModule, WorkspacesModule], controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ErrorFilter }],
})
export class AppModule {}
