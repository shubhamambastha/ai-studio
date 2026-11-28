import { readFileSync } from 'node:fs';
import { LlmError, type ProviderCredentials, type ProviderId } from './types.js';

const KEY_VAR: Record<ProviderId, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  gemini: 'GOOGLE_API_KEY',
  openai_compatible: 'OPENAI_COMPAT_API_KEY',
};

/** Reads NAME, or the file named by NAME_FILE (a Docker or systemd secret). Backend only. */
function read(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const file = env[`${name}_FILE`];
  const v = file ? readFileSync(file, 'utf8') : env[name];
  return v?.trim() || undefined;
}

export function loadCredentials(provider: ProviderId, env: NodeJS.ProcessEnv = process.env): ProviderCredentials {
  const apiKey = read(env, KEY_VAR[provider]);
  if (!apiKey) throw new LlmError('auth', `${KEY_VAR[provider]} is not set`);
  if (provider !== 'openai_compatible') return { apiKey };
  const baseUrl = read(env, 'OPENAI_COMPAT_BASE_URL');
  if (!baseUrl) throw new LlmError('auth', 'OPENAI_COMPAT_BASE_URL is not set');
  return { apiKey, baseUrl };
}

/** Providers that have credentials right now. Used by the smoke test. */
export function configuredProviders(env: NodeJS.ProcessEnv = process.env): ProviderId[] {
  return (Object.keys(KEY_VAR) as ProviderId[]).filter((p) => {
    try {
      loadCredentials(p, env);
      return true;
    } catch {
      return false;
    }
  });
}

/** Strips key values and key-shaped strings from text that may be stored or logged. */
export function redact(text: string, creds?: ProviderCredentials): string {
  let out = text;
  if (creds?.apiKey) out = out.split(creds.apiKey).join('[redacted]');
  return out.replace(/\b(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{20,})/g, '[redacted]');
}
