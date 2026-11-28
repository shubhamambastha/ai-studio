import { ConflictException, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { InjectRedis } from './tokens.js';

const DONE_TTL_SECONDS = 24 * 3600;
const PENDING_TTL_SECONDS = 60;

// docs/api.md: repeating a request with the same Idempotency-Key returns the first result.
// Stores the first response in Redis for a day.
// ponytail: the key is not tied to the request body, so the same key with a different body still gets the first result.
@Injectable()
export class Idempotency {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async run<T>(scope: string, key: string | undefined, work: () => Promise<T>): Promise<T> {
    if (!key) return work();
    const redis = this.redis;
    const k = `idem:${scope}:${key}`;
    if ((await redis.set(k, 'pending', 'EX', PENDING_TTL_SECONDS, 'NX')) !== 'OK') {
      const seen = await redis.get(k);
      if (seen && seen !== 'pending') return JSON.parse(seen) as T;
      throw new ConflictException({ code: 'IDEMPOTENCY_IN_PROGRESS', message: 'A request with this Idempotency-Key is still running.' });
    }
    try {
      const result = await work();
      await redis.set(k, JSON.stringify(result), 'EX', DONE_TTL_SECONDS);
      return result;
    } catch (err) {
      await redis.del(k); // a failed attempt can be retried with the same key
      throw err;
    }
  }
}
