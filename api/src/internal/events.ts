import { Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { InjectRedis } from '../queue/tokens.js';
import type { RunEvent } from './internal.schema.js';

const KEEP = 500; // events kept per run, for clients that reconnect with Last-Event-ID
const TTL_SECONDS = 24 * 3600;

// The worker posts execution events here. Each gets a per-run sequence number, goes on a capped list
// for replay, and is published for live subscribers. The SSE endpoint (step 14) reads both.
@Injectable()
export class RunEvents {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  static channel = (runId: string) => `run-events:${runId}`;
  static list = (runId: string) => `run-events-log:${runId}`;

  async publish(e: RunEvent) {
    const seqKey = `run-events-seq:${e.runId}`;
    const sequence = await this.redis.incr(seqKey);
    const payload = JSON.stringify({ type: e.type, runId: e.runId, stepId: e.stepId, sequence, createdAt: new Date().toISOString(), data: e.data });
    await this.redis
      .multi()
      .rpush(RunEvents.list(e.runId), payload)
      .ltrim(RunEvents.list(e.runId), -KEEP, -1)
      .expire(RunEvents.list(e.runId), TTL_SECONDS)
      .expire(seqKey, TTL_SECONDS)
      .publish(RunEvents.channel(e.runId), payload)
      .exec();
  }
}
