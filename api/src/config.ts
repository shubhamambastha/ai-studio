const { SESSION_SECRET = '', OWNER_PASSWORD_HASH = '', PUBLIC_ORIGIN = 'http://localhost:3000' } = process.env;

if (SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET is required (at least 32 characters)');
if (OWNER_PASSWORD_HASH && !OWNER_PASSWORD_HASH.startsWith('$argon2id$')) {
  throw new Error('OWNER_PASSWORD_HASH is not an argon2id hash. In a .env file, wrap it in single quotes.');
}

export const config = {
  sessionSecret: SESSION_SECRET,
  ownerPasswordHash: OWNER_PASSWORD_HASH, // empty until `npm run set-password` has run: login is then disabled
  publicOrigin: PUBLIC_ORIGIN,
};
