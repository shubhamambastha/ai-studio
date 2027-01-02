const { CONFIGURED_PROVIDERS = '', SESSION_SECRET = '', OWNER_PASSWORD_HASH = '', PUBLIC_ORIGIN = 'http://localhost:3000',
  INTERNAL_SERVICE_TOKEN = '', DEFAULT_RUN_BUDGET_USD = '2.00', MAX_RUN_BUDGET_USD = '10.00' } = process.env;

if (SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET is required (at least 32 characters)');
if (INTERNAL_SERVICE_TOKEN && INTERNAL_SERVICE_TOKEN.length < 32) throw new Error('INTERNAL_SERVICE_TOKEN must be at least 32 characters');
if (OWNER_PASSWORD_HASH && !OWNER_PASSWORD_HASH.startsWith('$argon2id$')) {
  throw new Error('OWNER_PASSWORD_HASH is not an argon2id hash. In a .env file, wrap it in single quotes.');
}

export const config = {
  sessionSecret: SESSION_SECRET,
  ownerPasswordHash: OWNER_PASSWORD_HASH, // empty until `npm run set-password` has run: login is then disabled
  publicOrigin: PUBLIC_ORIGIN,
  // Names of providers whose API key is set, such as "anthropic,openai". The API never holds the keys:
  // they belong to the worker. Docker Compose derives this list from .env.
  internalServiceToken: INTERNAL_SERVICE_TOKEN, // empty keeps /internal closed to everyone
  defaultRunBudgetUsd: DEFAULT_RUN_BUDGET_USD,
  maxRunBudgetUsd: MAX_RUN_BUDGET_USD,
  configuredProviders: new Set(CONFIGURED_PROVIDERS.split(',').map((p) => p.trim()).filter(Boolean)),
  // Public YouTube data for the Inspiration page and the agents' youtube_read. An empty key switches both off.
  // scores: the studio's own boom scores. Off until YouTube has approved them (docs/integrations.md).
  youtube: { apiKey: (process.env.YOUTUBE_API_KEY ?? '').trim(), runUnits: Number(process.env.YOUTUBE_RUN_UNITS) || undefined, scores: process.env.YOUTUBE_SCORES?.trim() === 'on' },
  // vidIQ keyword and outlier data for the agents. An empty key switches both tools off. runCredits is what one run may spend.
  vidiq: { apiKey: (process.env.VIDIQ_API_KEY ?? '').trim(), runCredits: Number(process.env.VIDIQ_RUN_CREDITS) || undefined },
  // Webhooks on your own n8n server (part 6). An empty URL or secret makes every call to n8n fail with a clear error.
  n8n: {
    webhookUrl: process.env.N8N_WEBHOOK_URL ?? '',
    webhookSecret: process.env.N8N_WEBHOOK_SECRET ?? '',
    clickupListId: process.env.CLICKUP_LIST_ID ?? '',
  },
  // Google Drive (part 8). The same encrypted file the media worker reads: the API writes it when you authorize in Settings.
  drive: {
    credentialsFile: process.env.DRIVE_CREDENTIALS_FILE ?? '',
    credentialKey: process.env.DRIVE_CREDENTIAL_KEY ?? '',
    footageFolderId: process.env.GOOGLE_DRIVE_FOLDER_ID ?? '',
    deliveryFolderId: process.env.GOOGLE_DRIVE_DELIVERY_FOLDER_ID ?? '',
  },
  // The OAuth client for the YouTube channel sign-in. Unset: Settings asks for it.
  youtubeClient: {
    id: process.env.YOUTUBE_CLIENT_ID?.trim() ?? '',
    secret: process.env.YOUTUBE_CLIENT_SECRET?.trim() ?? '',
  },
};
