import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Pool } from 'pg';
import { Public } from '../auth/public.decorator.js';
import { InjectPool } from '../db/db.module.js';
import { InjectRedis } from '../queue/tokens.js';

// Neither route reveals configuration or versions (docs/api.md).
@Controller('health')
export class HealthController {
  constructor(
    @InjectPool() private readonly pool: Pool,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  @Public()
  @Get()
  live() {
    return { service: 'api', status: 'ok' };
  }

  @Public()
  @Get('ready')
  async ready() {
    try {
      await Promise.all([this.pool.query('select 1'), this.redis.ping()]);
    } catch {
      throw new ServiceUnavailableException({ code: 'NOT_READY', message: 'The database or Redis is not reachable.' });
    }
    return { service: 'api', status: 'ready' };
  }
}
