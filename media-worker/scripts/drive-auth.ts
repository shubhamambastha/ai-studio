// One-time Google Drive authorization, run on your laptop (docs/build/08, steps 1 and 2).
//
//   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run drive-auth -- --out drive-credentials.enc
//   add  --create-delivery-folder "AI Studio renders"  to make the delivery folder (see below)
//
// It prints a consent URL, waits for Google to redirect back to this machine, and writes the refresh token into an
// encrypted file. Copy that file to the VM, and set DRIVE_CREDENTIALS_FILE (its path) and DRIVE_CREDENTIAL_KEY there.
// Never commit the file or the key.
import { randomBytes } from 'node:crypto';
import { saveCredentials } from '../src/drive/credentials.js';
import { DriveStorage } from '../src/drive/drive.js';
import { authorize } from '../src/drive/oauth.js';

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const need = (k: string) => process.env[k] || (() => { throw new Error(`${k} is required`); })();

const out = arg('--out') ?? 'drive-credentials.enc';
const clientId = need('GOOGLE_CLIENT_ID');
const clientSecret = need('GOOGLE_CLIENT_SECRET');
const generated = process.env.DRIVE_CREDENTIAL_KEY ? undefined : randomBytes(32).toString('hex');
const key = process.env.DRIVE_CREDENTIAL_KEY ?? generated!;

const refreshToken = await authorize({ clientId, clientSecret, onUrl: (u) => console.log(`\nOpen this URL in a browser, signed in as the Google account that holds the footage:\n\n${u}\n`) });
await saveCredentials(out, key, { clientId, clientSecret, refreshToken });
console.log(`Saved ${out} (encrypted, mode 600).`);
if (generated) console.log(`\nDRIVE_CREDENTIAL_KEY=${generated}\nKeep this key somewhere safe. The file cannot be read without it, and it must not sit next to the file.`);

const folderName = arg('--create-delivery-folder');
if (folderName) {
  // The drive.file scope only lets the app write into folders it made itself (or was handed), so make this one here.
  const drive = new DriveStorage({ credentials: async () => ({ clientId, clientSecret, refreshToken }) });
  console.log(`\nGOOGLE_DRIVE_DELIVERY_FOLDER_ID=${await drive.createFolder(folderName)}`);
}
