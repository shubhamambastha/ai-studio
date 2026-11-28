import { Module } from '@nestjs/common';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesRepository } from './workspaces.repository.js';

@Module({ controllers: [WorkspacesController], providers: [WorkspacesRepository] })
export class WorkspacesModule {}
