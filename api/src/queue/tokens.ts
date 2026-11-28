import { Inject } from '@nestjs/common';

export const REDIS = 'REDIS';
export const RUNS_QUEUE = 'RUNS_QUEUE';
export const InjectRedis = () => Inject(REDIS);
export const InjectRunsQueue = () => Inject(RUNS_QUEUE);
