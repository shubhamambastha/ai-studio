import { Module } from '@nestjs/common';
import { ExecutionsController } from './executions.controller.js';
import { ExecutionsRepository } from './executions.repository.js';

@Module({ controllers: [ExecutionsController], providers: [ExecutionsRepository] })
export class ExecutionsModule {}
