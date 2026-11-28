import { Controller, Get } from '@nestjs/common';

// Liveness only. /health/ready (database and Redis) arrives with the queue in step 7.
@Controller('health')
export class HealthController {
  @Get()
  live() {
    return { service: 'api', status: 'ok' };
  }
}
