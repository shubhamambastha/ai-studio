import { Global, Injectable, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { Idempotency } from './idempotency.js';
import { AGENT_DRAFTS_QUEUE, InjectAgentDraftsQueue, InjectRedis, InjectRunsQueue, REDIS, RUNS_QUEUE } from './tokens.js';

@Injectable()
class QueueCloser implements OnApplicationShutdown {
  constructor(
    @InjectRunsQueue() private readonly queue: Queue,
    @InjectAgentDraftsQueue() private readonly drafts: Queue,
    @InjectRedis() private readonly redis: Redis,
  ) {}
  async onApplicationShutdown() {
    await this.queue.close();
    await this.drafts.close();
    this.redis.disconnect();
  }
}

// One Redis client for the `runs` queue, idempotency keys and the readiness check.
// The queue (docs/build/02-api-nestjs.md) takes jobs `start`, `resume`, `retry-step` and `cancel`, and the worker consumes it.
@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      useFactory: () => {
        if (!process.env.REDIS_URL) throw new Error('REDIS_URL is required');
        // Fail a command after one retry instead of the default 20, so a Redis outage is a quick 503, not a hung request.
        const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
        // Unhandled, a lost Redis connection would crash the process.
        redis.on('error', (err) => new Logger('Redis').error(err.message));
        return redis;
      },
    },
    {
      provide: RUNS_QUEUE,
      inject: [REDIS],
      useFactory: (redis: Redis) =>
        new Queue('runs', {
          connection: redis,
          // The worker retries inside a run, so a failed job is not run again by the queue.
          defaultJobOptions: { attempts: 1, removeOnComplete: { age: 86_400, count: 1000 }, removeOnFail: { age: 7 * 86_400 } },
        }),
    },
    {
      // Drafting an agent with AI. Kept for an hour, long enough for the page to read the answer.
      provide: AGENT_DRAFTS_QUEUE,
      inject: [REDIS],
      useFactory: (redis: Redis) =>
        new Queue('agent-drafts', { connection: redis, defaultJobOptions: { attempts: 1, removeOnComplete: { age: 3600 }, removeOnFail: { age: 3600 } } }),
    },
    QueueCloser,
    Idempotency,
  ],
  exports: [REDIS, RUNS_QUEUE, AGENT_DRAFTS_QUEUE, Idempotency],
})
export class QueueModule {}
