import { Module } from '@nestjs/common';
import { ArtifactsController } from './artifacts.controller.js';
import { ArtifactsRepository } from './artifacts.repository.js';
import { DraftsController } from './drafts.controller.js';

@Module({ controllers: [ArtifactsController, DraftsController], providers: [ArtifactsRepository] })
export class ArtifactsModule {}
