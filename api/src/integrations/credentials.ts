import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmod, readFile, rename, writeFile } from 'node:fs/promises';

// The encrypted file the media worker reads (media-worker/src/drive/credentials.ts has the same format: AES-256-GCM, version 1).
// The API writes it when the owner authorizes Google Drive in Settings. Keep the two in step.

export interface DriveCredentials { clientId: string; clientSecret: string; refreshToken: string }

const keyOf = (hex: string) => {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('DRIVE_CREDENTIAL_KEY must be 64 hex characters (openssl rand -hex 32)');
  return Buffer.from(hex, 'hex');
};

/** Encrypts to `<file>.tmp` and renames, so a reader never sees half a file. */
export async function seal(file: string, keyHex: string, value: object): Promise<void> {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(keyHex), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const b64 = (b: Buffer) => b.toString('base64');
  await writeFile(`${file}.tmp`, JSON.stringify({ v: 1, iv: b64(iv), tag: b64(cipher.getAuthTag()), data: b64(data) }), { mode: 0o600 });
  await chmod(`${file}.tmp`, 0o600);
  await rename(`${file}.tmp`, file);
}

export async function open<T>(file: string, keyHex: string): Promise<T> {
  const raw = JSON.parse(await readFile(file, 'utf8')) as { v: number; iv: string; tag: string; data: string };
  if (raw.v !== 1) throw new Error(`unknown credential file version ${raw.v}`);
  const d = createDecipheriv('aes-256-gcm', keyOf(keyHex), Buffer.from(raw.iv, 'base64'));
  d.setAuthTag(Buffer.from(raw.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(raw.data, 'base64')), d.final()]).toString('utf8')) as T;
}
