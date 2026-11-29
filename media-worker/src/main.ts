import { resolve } from 'node:path';
import { HttpMediaApi, startConsumer } from './consumer.js';
import { loadCredentials } from './drive/credentials.js';
import { DriveStorage } from './drive/drive.js';

const need = (k: string) => process.env[k] || (() => { throw new Error(`${k} is required`); })();

const api = new HttpMediaApi(need('API_URL'), need('INTERNAL_SERVICE_TOKEN'));

// Google Drive is optional: with no credential file the media worker still renders, and Drive jobs fail with a clear message.
const driveFile = process.env.DRIVE_CREDENTIALS_FILE;
const driveKey = process.env.DRIVE_CREDENTIAL_KEY;
const drive =
  driveFile && driveKey
    ? new DriveStorage({
        credentials: () => loadCredentials(driveFile, driveKey),
        footageFolderId: process.env.GOOGLE_DRIVE_FOLDER_ID || undefined,
        deliveryFolderId: process.env.GOOGLE_DRIVE_DELIVERY_FOLDER_ID || undefined,
        onHealth: (health, reason) => api.integrationHealth('google_drive', health, reason),
      })
    : undefined;

const consumer = startConsumer(need('REDIS_URL'), {
  api,
  drive,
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
