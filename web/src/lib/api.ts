// The one way the browser talks to the API. It returns data, or throws an ApiError that says what went wrong
// in plain words. A 401 sends the visitor to login. Nothing here shows a stack trace or raw server text.

export type ApiErrorBody = { error?: string; code?: string; message?: string; fields?: Record<string, string>; correlationId?: string };

export class ApiError extends Error {
  constructor(public status: number, public body: ApiErrorBody = {}) {
    super(body.message ?? `Request failed (${status})`);
  }
  get code() { return this.body.code ?? this.body.error; }
  /** One message per field, to show next to each input. Empty when the error isn't about fields. */
  get fields() { return this.body.fields ?? {}; }
}

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api/v1";

/** What to show the owner. Never the raw server message for a server fault. */
export function describe(e: unknown): string {
  if (!(e instanceof ApiError)) return "Something went wrong. Try again.";
  if (e.status === 0) return "Can't reach the server. Check that it's running, then try again.";
  if (e.status >= 500) return `The server had a problem.${e.body.correlationId ? ` Reference: ${e.body.correlationId}.` : ""} Try again in a moment.`;
  return e.body.message ?? "That didn't work. Try again.";
}

/** Sent on `window` after a write succeeds, so counts that stay on screen can reload (useLive in lib/use-api.ts). */
export const WRITE_EVENT = "api:write";

type Options = { method?: string; body?: unknown; idempotencyKey?: string; signal?: AbortSignal };

export async function api<T = void>(path: string, { method = "GET", body, idempotencyKey, signal }: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method, signal, credentials: "same-origin",
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, { message: "Can't reach the server." });
  }

  if (res.ok && method !== "GET" && typeof window !== "undefined") window.dispatchEvent(new Event(WRITE_EVENT));
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown;
  try { data = text ? JSON.parse(text) : undefined; } catch { data = undefined; } // a proxy error page, not JSON

  if (!res.ok) {
    // A session that has ended. Login itself answers 401 for a wrong password, so it is left to the form.
    if (res.status === 401 && path !== "/auth/login" && typeof window !== "undefined") {
      const here = window.location.pathname + window.location.search;
      window.location.replace(`/login?reason=expired&next=${encodeURIComponent(here)}`);
    }
    throw new ApiError(res.status, (data && typeof data === "object" ? data : {}) as ApiErrorBody);
  }
  return data as T;
}
