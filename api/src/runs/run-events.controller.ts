import { Controller, Headers, NotFoundException, Param, Sse } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { RunEventStream } from './run-events.stream.js';
import { RunsRepository } from './runs.repository.js';

@Controller('runs')
export class RunEventsController {
  constructor(
    private readonly stream: RunEventStream,
    private readonly runs: RunsRepository,
  ) {}

  /** Server-sent events. `Last-Event-ID` is the last sequence number the client saw. GET /runs/:id still works as a polling fallback. */
  @Sse(':id/events')
  async events(@Param('id', UuidPipe) id: string, @Headers('last-event-id') lastEventId?: string): Promise<Observable<MessageEvent>> {
    if (!(await this.runs.exists(id))) throw new NotFoundException('Run not found');
    const last = Number(lastEventId);
    return this.stream.open(id, Number.isInteger(last) && last > 0 ? last : 0);
  }
}
