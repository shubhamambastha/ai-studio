// Sends one real job through Redis and the BullMQ consumer, against fixture footage. Needs Redis:
//   docker run -d --rm --name media-redis -p 127.0.0.1:6390:6379 redis:7.4-alpine
//   REDIS_URL=redis://127.0.0.1:6390 npx tsx scripts/queue-smoke.ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Queue, QueueEvents } from 'bullmq';
import { redisConnection, startConsumer, type MediaApi } from '../src/consumer.js';
import { makeRoot } from '../test/fixtures.js';

const url = process.env.REDIS_URL ?? 'redis://127.0.0.1:6390';
const root = makeRoot();
const log: string[] = [];
const api: MediaApi = {
  progress: async (id, f) => void log.push(`progress ${id} ${f}`),
  complete: async (id, r) => void log.push(`complete ${id} ${JSON.stringify(r.outputs)}`),
  fail: async (id, r) => void log.push(`fail ${id} ${r.kind}: ${r.message}`),
  registerAsset: async () => { throw new Error('not used here'); },
  integrationHealth: async () => {},
};
const consumer = startConsumer(url, { api, root, scratch: mkdtempSync(join(tmpdir(), 'scr-')), templatesDir: new URL('../templates', import.meta.url).pathname, minFreeDiskPercent: 0 });
const queue = new Queue('media', { connection: redisConnection(url) });
const events = new QueueEvents('media', { connection: redisConnection(url) });

const job = await queue.add('render', { jobId: 'smoke-1', runId: 'run-1', params: { type: 'proxy', input: 'footage/tone-10s.mp4', output: 'renders/smoke/proxy.mp4' } }, { attempts: 1 });
await job.waitUntilFinished(events, 60_000);
console.log(log.join('\n'));
await consumer.close(); await queue.obliterate({ force: true }); await queue.close(); await events.close();
process.exit(log.some((l) => l.startsWith('complete')) ? 0 : 1);
