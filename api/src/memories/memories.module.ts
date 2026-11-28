import { Module } from '@nestjs/common';
import { MemoriesController } from './memories.controller.js';
import { MemoriesRepository } from './memories.repository.js';

@Module({ controllers: [MemoriesController], providers: [MemoriesRepository] })
export class MemoriesModule {}
