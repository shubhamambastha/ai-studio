import { api, ApiError, describe } from "@/lib/api";

export const login = (password: string) => api<{ user: { id: string; role: string } }>("/auth/login", { method: "POST", body: { password } });
export const logout = () => api("/auth/logout", { method: "POST" });

// Only allow same-site paths, so ?next= can't send the owner to another site.
export const safeNext = (next?: string) => (next && /^\/(?!\/|\\)/.test(next) ? next : "/");

/** What to say when sign-in fails. A wrong password stays generic on purpose. */
export function loginMessage(e: unknown): string {
  if (e instanceof ApiError && e.status === 401) return "Wrong password.";
  if (e instanceof ApiError && (e.status === 429 || e.status === 503)) return e.body.message ?? describe(e); // lockout, or no owner password set yet
  return describe(e);
}
