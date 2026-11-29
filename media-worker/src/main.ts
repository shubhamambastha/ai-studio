import { resolve } from 'node:path';
import { HttpMediaApi, startConsumer } from './consumer.js';

const need = (k: string) => process.env[k] || (() => { throw new Error(`${k} is required`); })();

const consumer = startConsumer(need('REDIS_URL'), {
  api: new HttpMediaApi(need('API_URL'), need('INTERNAL_SERVICE_TOKEN')),
  root: process.env.NAS_MOUNT_PATH ?? '/mnt/media',
  scratch: process.env.SCRATCH_PATH ?? '/srv/ai-studio/scratch',
  templatesDir: resolve(import.meta.dirname, '../templates'), // src/ and dist/src/ both sit one level under it
  minFreeDiskPercent: Number(process.env.MIN_FREE_DISK_PERCENT ?? 20),
});
process.stderr.write('media worker ready\n');

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, async () => {
    await consumer.close();
    process.exit(0);
  });
}
