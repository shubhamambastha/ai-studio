import { Injectable, Logger } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Observable, interval, map, merge } from 'rxjs';
import { RunEvents } from '../internal/events.js';
import { InjectRedis } from '../queue/tokens.js';
import { replayOrder, type StreamedEvent } from './replay.js';

const HEARTBEAT_MS = 25_000; // keeps a proxy from closing a quiet connection

// Live events for one run (GET /runs/:id/events). The worker posts events to /internal/events, which numbers them,
// keeps the last 500 in a Redis list and publishes them. A client that reconnects with Last-Event-ID gets what it missed.
@Injectable()
export class RunEventStream {
  private readonly log = new Logger('RunEventStream');

  constructor(@InjectRedis() private readonly redis: Redis) {}

  open(runId: string, lastSeq: number): Observable<MessageEvent> {
    const events = new Observable<MessageEvent>((out) => {
      // A connection in subscriber mode can't run other commands, so each stream gets its own.
      const sub = this.redis.duplicate();
      let sent = lastSeq;
      let replaying = true;
      const buffered: StreamedEvent[] = [];
      const send = (e: StreamedEvent) => {
        if (e.sequence <= sent) return;
        sent = e.sequence;
        out.next({ id: String(e.sequence), type: e.type, data: e });
      };

      sub.on('message', (_channel, payload: string) => {
        const e = JSON.parse(payload) as StreamedEvent;
        if (replaying) buffered.push(e);
        else send(e);
      });
      sub.on('error', (err) => this.log.error(`subscriber for run ${runId}: ${err.message}`));

      (async () => {
        // Subscribe before reading the log, so no event falls between the two. Duplicates are dropped by sequence.
        await sub.subscribe(RunEvents.channel(runId));
        const logged = (await this.redis.lrange(RunEvents.list(runId), 0, -1)).map((s) => JSON.parse(s) as StreamedEvent);
        for (const e of replayOrder(lastSeq, logged, buffered)) send(e);
        replaying = false;
      })().catch((err) => out.error(err));

      return () => sub.disconnect();
    });
    const heartbeat = interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ comment: 'keep-alive' })));
    return merge(events, heartbeat);
  }
}
