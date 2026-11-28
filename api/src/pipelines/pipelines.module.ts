import { Module } from '@nestjs/common';
import { PipelinesController } from './pipelines.controller.js';
import { PipelinesRepository } from './pipelines.repository.js';

@Module({ controllers: [PipelinesController], providers: [PipelinesRepository], exports: [PipelinesRepository] })
export class PipelinesModule {}
