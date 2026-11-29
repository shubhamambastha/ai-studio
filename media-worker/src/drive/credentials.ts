import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';

/** What the worker needs to get an access token. One encrypted file holds all three; `integrations.credential_ref` points at it. */
export interface DriveCredentials { clientId: string; clientSecret: string; refreshToken: string }

const keyOf = (hex: string) => {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('DRIVE_CREDENTIAL_KEY must be 64 hex characters (openssl rand -hex 32)');
  return Buffer.from(hex, 'hex');
};

/** AES-256-GCM, so a wrong key or an edited file fails loudly instead of decrypting to garbage. */
export async function saveCredentials(file: string, keyHex: string, c: DriveCredentials): Promise<void> {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(keyHex), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(c), 'utf8'), cipher.final()]);
  const b64 = (b: Buffer) => b.toString('base64');
  await writeFile(file, JSON.stringify({ v: 1, iv: b64(iv), tag: b64(cipher.getAuthTag()), data: b64(data) }), { mode: 0o600 });
  await chmod(file, 0o600); // `mode` only applies when the file is new
}

export async function loadCredentials(file: string, keyHex: string): Promise<DriveCredentials> {
  const raw = JSON.parse(await readFile(file, 'utf8')) as { v: number; iv: string; tag: string; data: string };
  if (raw.v !== 1) throw new Error(`unknown credential file version ${raw.v}`);
  const d = createDecipheriv('aes-256-gcm', keyOf(keyHex), Buffer.from(raw.iv, 'base64'));
  d.setAuthTag(Buffer.from(raw.tag, 'base64'));
  const plain = Buffer.concat([d.update(Buffer.from(raw.data, 'base64')), d.final()]).toString('utf8');
  const c = JSON.parse(plain) as DriveCredentials;
  if (!c.clientId || !c.clientSecret || !c.refreshToken) throw new Error('credential file is missing a field');
  return c;
}
