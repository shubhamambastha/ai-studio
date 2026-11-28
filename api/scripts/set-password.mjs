// Sets the owner password. Writes OWNER_PASSWORD_HASH into the env file, and creates SESSION_SECRET and
// INTERNAL_SERVICE_TOKEN (the worker's token) if they are missing.
// Run from api/:  npm run set-password [path-to-env-file]   (default ../.env)
import { hash } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const envFile = process.argv[2] ?? '../.env';
if (!process.stdin.isTTY) throw new Error('Run this in a terminal: the password is read without echo.');

function ask(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u0003') process.exit(130);
        value = c === '\u007f' ? value.slice(0, -1) : value + c;
      }
    };
    process.stdin.on('data', onData);
  });
}

// Single quotes keep Docker Compose from treating the $ signs in the hash as variables.
function setKey(text, key, value) {
  const line = `${key}='${value}'`;
  const re = new RegExp(`^${key}=.*$`, 'm');
  return re.test(text) ? text.replace(re, () => line) : text.replace(/\n?$/, '\n') + line + '\n';
}

const password = await ask('New owner password (12+ characters): ');
if (password.length < 12) throw new Error('Password must be at least 12 characters.');
if (password !== (await ask('Repeat it: '))) throw new Error('Passwords do not match.');

let text = await readFile(envFile, 'utf8').catch((e) => (e.code === 'ENOENT' ? '' : Promise.reject(e)));
text = setKey(text, 'OWNER_PASSWORD_HASH', await hash(password));
for (const key of ['SESSION_SECRET', 'INTERNAL_SERVICE_TOKEN']) {
  if (!new RegExp(`^${key}=.+$`, 'm').test(text)) text = setKey(text, key, randomBytes(32).toString('hex'));
}
await writeFile(envFile, text, { mode: 0o600 });
console.log(`Saved to ${envFile}. Restart the API: docker compose up -d api`);
