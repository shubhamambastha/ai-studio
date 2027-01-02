// What GET /integrations returns (api/src/integrations/integrations.service.ts), in words for the Settings screen.

export type IntegrationHealth = "healthy" | "needs_reauth" | "configured" | "error" | "not_set_up" | "unknown";

export interface Integration {
  id: "google_drive" | "youtube_analytics" | "clickup" | "notifications" | "vidiq";
  name: string;
  health: IntegrationHealth;
  reason?: string;
  /** "app": Authorize here. "n8n": the credential is in n8n, so the hint says where. "env": a key in .env. */
  authorize: "app" | "n8n" | "env";
  canTest: boolean;
  /** The OAuth client is in .env, so Authorize goes straight to Google. */
  hasClient?: boolean;
  hint: string;
}

export const healthLabel: Record<IntegrationHealth, string> = {
  healthy: "Healthy",
  needs_reauth: "Needs reauthorization",
  configured: "Set up, not used yet",
  error: "Last attempt failed",
  not_set_up: "Not set up",
  unknown: "Saved, not checked yet",
};

/** Only these need attention. The rest are fine or just not started. */
export const isProblem = (h: IntegrationHealth) => h === "needs_reauth" || h === "error";

/** The button on a Google row: the first sign-in says Authorize, and anything already saved says Reauthorize. */
export const authorizeLabel = (h: IntegrationHealth) => (h === "not_set_up" ? "Authorize" : "Reauthorize");

/** The ones with a Google sign-in, as a sentence starts with them. */
const signedIn: Record<string, string> = { google_drive: "Google Drive is authorized.", youtube_analytics: "Your YouTube channel is connected. The Analytics tab now shows its figures." };

/** Where Google sent the browser back to: `/settings?integration=...&status=...`. The API only ever sets one of these. */
export function callbackMessage(integration: string | null, status: string | null): { ok: boolean; text: string } | null {
  if (!status || !integration || !Object.hasOwn(signedIn, integration)) return null;
  const bad: Record<string, string> = {
    denied: "Google didn't give access. Authorize again, tick every permission and choose Allow.",
    state: "That sign-in link expired or was already used. Authorize again.",
    exchange: "Google refused the client ID or secret. Check them in Google Cloud, then authorize again.",
    no_refresh_token: "Google gave no lasting access. Remove the app at myaccount.google.com/permissions, then authorize again.",
    config: "The API has no place to save the sign-in. Set DRIVE_CREDENTIALS_FILE and DRIVE_CREDENTIAL_KEY, then authorize again.",
  };
  return status === "ok" ? { ok: true, text: signedIn[integration] } : { ok: false, text: bad[status] ?? "Authorizing didn't finish. Try again." };
}
