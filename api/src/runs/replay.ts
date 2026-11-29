export interface StreamedEvent {
  sequence: number;
  type: string;
  [key: string]: unknown;
}

/**
 * What to send a client that has seen events up to `lastSeq`: everything newer from the stored log and from the
 * live events that arrived while the log was being read, once each, in sequence order.
 */
export function replayOrder(lastSeq: number, logged: StreamedEvent[], buffered: StreamedEvent[]): StreamedEvent[] {
  const bySequence = new Map<number, StreamedEvent>();
  for (const e of [...logged, ...buffered]) if (e.sequence > lastSeq) bySequence.set(e.sequence, e);
  return [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
}
