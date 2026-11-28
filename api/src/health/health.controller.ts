import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';

// Liveness only. /health/ready (database and Redis) arrives with the queue in step 7.
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  live() {
    return { service: 'api', status: 'ok' };
  }
}
