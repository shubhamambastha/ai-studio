import { randomBytes, timingSafeEqual } from 'node:crypto';
import { access, rm } from 'node:fs/promises';
import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Pool } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { config } from '../config.js';
import { InjectPool } from '../db/db.module.js';
import { withTransaction } from '../db/tx.js';
import { N8nService } from '../n8n/n8n.service.js';
import { VidiqAuthError, vidiqBalance, vidiqRead, type VidiqInput } from '../vidiq/vidiq.js';
import { open, seal, type DriveCredentials } from './credentials.js';

export const DRIVE = 'google_drive';
const SCOPES = ['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/drive.file'];
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const PENDING_MINUTES = 10;

export type Health = 'healthy' | 'needs_reauth';
/** Why a callback went back to Settings without a token. A fixed set, so nothing from Google or the exchange reaches the address bar. */
export type AuthFailure = 'denied' | 'state' | 'exchange' | 'no_refresh_token' | 'config';

export interface IntegrationView {
  id: 'google_drive' | 'clickup' | 'notifications' | 'vidiq';
  name: string;
  health: 'healthy' | 'needs_reauth' | 'configured' | 'error' | 'not_set_up' | 'unknown';
  reason?: string;
  /** `app`: the Authorize button here. `n8n`: the credential is in n8n, so the button explains where. `env`: a key in .env. */
  authorize: 'app' | 'n8n' | 'env';
  canTest: boolean;
  hint: string;
}

const exists = (f: string) => access(f).then(() => true, () => false);

@Injectable()
export class IntegrationsService {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly n8n: N8nService,
  ) {}

  /** Tests replace this. */
  fetchFn: typeof fetch = (...a) => fetch(...a);

  private driveConfigured() {
    return !!config.drive.credentialsFile && !!config.drive.credentialKey;
  }

  // ---- health ----------------------------------------------------------------------------------------------------

  /**
   * Records a provider's health. When it turns to `needs_reauth` the owner gets one notification through n8n: the row remembers
   * that it was sent (`notified_at`), and a failed send leaves it unset, so the next report tries again.
   */
  async setHealth(provider: typeof DRIVE, health: Health, reason?: string) {
    const changed = await withTransaction(this.pool, async (db) => {
      const { rows } = await db.query('select health, health_reason from integrations where provider = $1 for update', [provider]);
      const prev = rows[0];
      if (!prev) {
        await db.query('insert into integrations (provider, credential_ref, scopes, health, health_reason) values ($1, $2, $3, $4, $5)', [provider, config.drive.credentialsFile || 'worker-managed', SCOPES, health, reason ?? null]);
      } else {
        await db.query(
          `update integrations set health = $2::text, health_reason = $3,
             health_changed_at = case when health <> $2::text then now() else health_changed_at end,
             notified_at = case when $2::text = 'healthy' then null else notified_at end
           where provider = $1`,
          [provider, health, reason ?? null],
        );
      }
      const did = prev?.health !== health;
      if (did) await writeAudit(db, { actor: 'system', action: 'integration.health_changed', target: provider, outcome: health });
      return did;
    });
    if (health === 'needs_reauth') await this.notifyOnce(provider);
    return { changed };
  }

  private async notifyOnce(provider: string) {
    const { rows } = await this.pool.query('select notified_at, (extract(epoch from health_changed_at) * 1000)::bigint as at from integrations where provider = $1', [provider]);
    if (!rows[0] || rows[0].notified_at) return;
    // The key holds the moment the health changed, so a second report of the same outage sends nothing, and a later outage does.
    await this.n8n.notify(`integration:${provider}:needs_reauth:${rows[0].at}`, { type: 'integration_needs_reauth', title: 'Google Drive needs to be reauthorized', link: `${config.publicOrigin}/settings` });
    await this.pool.query('update integrations set notified_at = now() where provider = $1 and notified_at is null', [provider]);
  }

  // ---- what Settings shows ---------------------------------------------------------------------------------------

  async list(): Promise<IntegrationView[]> {
    const { rows } = await this.pool.query('select provider, health, health_reason from integrations');
    const drive = rows.find((r) => r.provider === DRIVE);
    const n8nSet = !!config.n8n.webhookUrl && !!config.n8n.webhookSecret;
    const last = async (provider: string) =>
      (await this.pool.query('select status, last_error from external_actions where provider = $1 order by updated_at desc limit 1', [provider])).rows[0] as { status: string; last_error: string | null } | undefined;
    const fromAction = (set: boolean, a: Awaited<ReturnType<typeof last>>): Pick<IntegrationView, 'health' | 'reason'> =>
      !set ? { health: 'not_set_up' } : a?.status === 'succeeded' ? { health: 'healthy' } : a?.status === 'failed' ? { health: 'error', reason: a.last_error ?? undefined } : { health: 'configured' };

    return [
      {
        id: DRIVE, name: 'Google Drive', authorize: 'app', canTest: true,
        health: drive?.health ?? (this.driveConfigured() && (await exists(config.drive.credentialsFile)) ? 'unknown' : 'not_set_up'),
        reason: drive?.health_reason ?? undefined,
        hint: this.driveConfigured()
          ? 'Reads your footage folder and writes finished videos to the delivery folder. Needs a Google "Web application" OAuth client.'
          : 'Set DRIVE_CREDENTIALS_FILE and DRIVE_CREDENTIAL_KEY on the API, then authorize here.',
      },
      {
        id: 'clickup', name: 'ClickUp', authorize: 'n8n', canTest: false,
        ...fromAction(n8nSet && !!config.n8n.clickupListId, await last('clickup')),
        hint: 'The ClickUp token is a credential in n8n ("ClickUp token"). Here you set N8N_WEBHOOK_URL, N8N_WEBHOOK_SECRET and CLICKUP_LIST_ID. The status shows the last time tasks were created.',
      },
      {
        id: 'notifications', name: 'Notifications (Telegram)', authorize: 'n8n', canTest: false,
        ...fromAction(n8nSet, await last('n8n')),
        hint: 'The Telegram bot is a credential in n8n ("Telegram bot"), and the chat is NOTIFY_TELEGRAM_CHAT_ID on your n8n server.',
      },
      {
        id: 'vidiq', name: 'vidIQ', authorize: 'env', canTest: !!config.vidiq.apiKey,
        health: config.vidiq.apiKey ? 'unknown' : 'not_set_up',
        hint: config.vidiq.apiKey
          ? 'Gives the YouTube agents keyword demand and breakout videos. Each lookup costs 5 vidIQ credits. Testing is free.'
          : 'Create an API key at app.vidiq.com/account/settings/mcp, set it as VIDIQ_API_KEY in .env, then restart the API and the worker.',
      },
    ];
  }

  // ---- vidIQ: an API key in .env ----------------------------------------------------------------------------------

  private vidiqEnv() {
    const { apiKey, runCredits } = config.vidiq;
    return { apiKey, limitCredits: runCredits, fetchImpl: this.fetchFn };
  }

  /** A vidIQ failure is a 422 with its reason, so the agent can say what it could not read, and nothing retries it. */
  async readVidiq(runId: string, input: VidiqInput) {
    if (!config.vidiq.apiKey) throw new UnprocessableEntityException({ code: 'VIDIQ_NOT_CONFIGURED', message: 'vidIQ is not set up. Add VIDIQ_API_KEY to .env, then restart the API.' });
    try {
      return await vidiqRead(this.vidiqEnv(), runId, input);
    } catch (e) {
      throw new UnprocessableEntityException({ code: 'VIDIQ_FAILED', message: e instanceof Error ? e.message : 'vidIQ could not be read.' });
    }
  }

  async testVidiq(): Promise<{ ok: boolean; message: string; health?: IntegrationView['health'] }> {
    if (!config.vidiq.apiKey) return { ok: false, message: 'Not set up yet. Set VIDIQ_API_KEY, then restart the API.' };
    try {
      const left = await vidiqBalance(this.vidiqEnv());
      return { ok: true, message: left === 'unlimited' ? 'vidIQ accepted the key.' : `vidIQ accepted the key. ${left} credits left.`, health: 'healthy' };
    } catch (e) {
      // An outage says nothing about the key, so only a refusal changes the status.
      if (e instanceof VidiqAuthError) return { ok: false, message: `${e.message}.`, health: 'error' };
      return { ok: false, message: "Couldn't check vidIQ. Try again in a moment." };
    }
  }

  // ---- Google Drive: authorize in the app -------------------------------------------------------------------------

  private pendingFile = () => `${config.drive.credentialsFile}.pending`;
  readonly redirectUri = () => `${config.publicOrigin}/api/v1/integrations/google_drive/callback`;

  /**
   * Step one. The client secret goes into a short-lived encrypted file, not into the address Google sends the browser back to.
   * The state is a random value kept in that file, and the callback needs both the owner's session and a matching state.
   */
  async startDriveAuthorization(clientId: string, clientSecret: string): Promise<string> {
    if (!this.driveConfigured()) throw new UnprocessableEntityException('Set DRIVE_CREDENTIALS_FILE and DRIVE_CREDENTIAL_KEY on the API first');
    const state = randomBytes(24).toString('hex');
    await seal(this.pendingFile(), config.drive.credentialKey, { clientId, clientSecret, state, expires: Date.now() + PENDING_MINUTES * 60_000 });
    const url = new URL(AUTH_URL);
    url.search = new URLSearchParams({
      client_id: clientId, redirect_uri: this.redirectUri(), response_type: 'code', scope: SCOPES.join(' '),
      access_type: 'offline', prompt: 'consent', state,
    }).toString();
    return url.toString();
  }

  /** Step two, the browser coming back from Google. Returns what to tell Settings. */
  async finishDriveAuthorization(q: { code?: string; state?: string; error?: string }): Promise<{ ok: true } | { ok: false; why: AuthFailure }> {
    if (!this.driveConfigured()) return { ok: false, why: 'config' };
    let pending: { clientId: string; clientSecret: string; state: string; expires: number };
    try {
      pending = await open(this.pendingFile(), config.drive.credentialKey);
    } catch {
      return { ok: false, why: 'state' }; // nothing was started here, or it was already used
    }
    const given = Buffer.from(q.state ?? '');
    const want = Buffer.from(pending.state);
    if (given.length !== want.length || !timingSafeEqual(given, want) || pending.expires < Date.now()) return { ok: false, why: 'state' };
    await rm(this.pendingFile(), { force: true }); // one use
    if (q.error || !q.code) return { ok: false, why: 'denied' };

    const res = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: q.code, client_id: pending.clientId, client_secret: pending.clientSecret, redirect_uri: this.redirectUri(), grant_type: 'authorization_code' }),
    }).catch(() => null);
    const j = (await res?.json().catch(() => ({}))) as { refresh_token?: string } | undefined;
    if (!res?.ok) return { ok: false, why: 'exchange' };
    if (!j?.refresh_token) return { ok: false, why: 'no_refresh_token' };

    await seal(config.drive.credentialsFile, config.drive.credentialKey, { clientId: pending.clientId, clientSecret: pending.clientSecret, refreshToken: j.refresh_token } satisfies DriveCredentials);
    await this.setHealth(DRIVE, 'healthy');
    await writeAudit(this.pool, { actor: 'owner', action: 'integration.authorized', target: DRIVE, outcome: 'ok' });
    return { ok: true };
  }

  /** Asks Google for an access token with the saved refresh token. The same check the media worker makes before every job. */
  async testDrive(): Promise<{ ok: boolean; message: string; health?: Health }> {
    if (!this.driveConfigured()) return { ok: false, message: 'Not set up yet. Set DRIVE_CREDENTIALS_FILE and DRIVE_CREDENTIAL_KEY on the API, then authorize.' };
    let c: DriveCredentials;
    try {
      c = await open<DriveCredentials>(config.drive.credentialsFile, config.drive.credentialKey);
    } catch {
      return { ok: false, message: 'No saved sign-in yet. Authorize Google Drive first.' };
    }
    const res = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' }),
    }).catch(() => null);
    if (!res) return { ok: false, message: "Couldn't reach Google. Check the server's network, then test again." };
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) {
      await this.setHealth(DRIVE, 'healthy');
      return { ok: true, message: 'Google accepted the saved sign-in.', health: 'healthy' };
    }
    if (j.error === 'invalid_grant' || j.error === 'invalid_client') {
      await this.setHealth(DRIVE, 'needs_reauth', `Google rejected the saved sign-in (${j.error})`);
      return { ok: false, message: 'The sign-in expired or was revoked. Reauthorize Google Drive, then test again.', health: 'needs_reauth' };
    }
    return { ok: false, message: `Google answered ${res.status}. Try again in a moment.` };
  }
}
