import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntegrationsSection } from "@/components/integrations-section";
import { ApiError } from "@/lib/api";
import { authorizeLabel, callbackMessage } from "@/lib/integrations";

const calls: { path: string; method?: string; body?: unknown }[] = [];
let answers: Record<string, unknown | (() => unknown)> = {};
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    calls.push({ path, ...o });
    const a = answers[`${o.method ?? "GET"} ${path}`];
    const v = typeof a === "function" ? (a as () => unknown)() : a;
    if (v instanceof Error) throw v;
    return v;
  }),
}));

const list = (drive: object = {}) => [
  { id: "google_drive", name: "Google Drive", health: "not_set_up", authorize: "app", canTest: true, hint: "Reads your footage folder.", ...drive },
  { id: "clickup", name: "ClickUp", health: "healthy", authorize: "n8n", canTest: false, hint: "The ClickUp token is a credential in n8n." },
];

beforeEach(() => {
  calls.length = 0;
  answers = { "GET /integrations": list() };
  window.history.replaceState(null, "", "/settings");
});
afterEach(cleanup);

describe("IntegrationsSection", () => {
  it("lists each integration with its state, and explains where an n8n one is set up", async () => {
    render(<IntegrationsSection />);
    expect(await screen.findByText("Google Drive")).toBeTruthy();
    expect(screen.getByText("Not set up")).toBeTruthy();
    expect(screen.getByText("Healthy")).toBeTruthy();
    expect(screen.getByText(/credential in n8n/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /test connection/i })).toHaveLength(1); // ClickUp has no test of its own
    expect(screen.getAllByRole("button", { name: /^authorize$/i })).toHaveLength(1);
  });

  it("asks for the client, shows the redirect address to register, and sends the browser to Google", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, origin: "http://localhost:3000", search: "", pathname: "/settings" });
    answers["POST /integrations/google_drive/authorize"] = { url: "https://accounts.google.com/o/oauth2/v2/auth?x=1", redirectUri: "http://localhost:3000/api/v1/integrations/google_drive/callback" };
    const user = userEvent.setup();
    render(<IntegrationsSection />);
    await user.click(await screen.findByRole("button", { name: /^authorize$/i }));
    expect(screen.getByText("http://localhost:3000/api/v1/integrations/google_drive/callback")).toBeTruthy();
    const go = screen.getByRole("button", { name: /continue to google/i }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    await user.type(screen.getByLabelText("Client ID"), "123-abc.apps.googleusercontent.com");
    await user.type(screen.getByLabelText("Client secret"), "GOCSPX-secret_123");
    expect((screen.getByLabelText("Client secret") as HTMLInputElement).type).toBe("password");
    await user.click(go);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://accounts.google.com/o/oauth2/v2/auth?x=1"));
    expect(calls.at(-1)).toMatchObject({ path: "/integrations/google_drive/authorize", method: "POST", body: { clientId: "123-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-secret_123" } });
    vi.unstubAllGlobals();
  });

  it("gives each Google sign-in its own redirect address", async () => {
    answers["GET /integrations"] = [{ id: "youtube_analytics", name: "YouTube channel", health: "not_set_up", authorize: "app", canTest: true, hint: "Fills the Analytics tab." }];
    const user = userEvent.setup();
    render(<IntegrationsSection />);
    await user.click(await screen.findByRole("button", { name: /^authorize$/i }));
    expect(screen.getByText(/\/api\/v1\/integrations\/youtube_analytics\/callback$/)).toBeTruthy();
  });

  it("goes straight to Google when the client is in .env, and shows why if that fails", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, search: "", pathname: "/settings" });
    answers["GET /integrations"] = [{ id: "youtube_analytics", name: "YouTube channel", health: "not_set_up", authorize: "app", canTest: true, hasClient: true, hint: "Fills the Analytics tab." }];
    answers["POST /integrations/youtube_analytics/authorize"] = new ApiError(422, { message: "Set DRIVE_CREDENTIAL_KEY first" });
    const user = userEvent.setup();
    render(<IntegrationsSection />);
    await user.click(await screen.findByRole("button", { name: /^authorize$/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/DRIVE_CREDENTIAL_KEY/);
    answers["POST /integrations/youtube_analytics/authorize"] = { url: "https://accounts.google.com/x", redirectUri: "r" };
    await user.click(screen.getByRole("button", { name: /^authorize$/i }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://accounts.google.com/x"));
    expect(screen.queryByLabelText("Client ID")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("shows the API's message for a field it refused, next to that field", async () => {
    answers["POST /integrations/google_drive/authorize"] = new ApiError(400, { message: "The request is not valid.", fields: { clientSecret: "A Google client secret has letters, digits, dashes and underscores only" } });
    const user = userEvent.setup();
    render(<IntegrationsSection />);
    await user.click(await screen.findByRole("button", { name: /^authorize$/i }));
    await user.type(screen.getByLabelText("Client ID"), "123-abc.apps.googleusercontent.com");
    await user.type(screen.getByLabelText("Client secret"), "a&b=c");
    await user.click(screen.getByRole("button", { name: /continue to google/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/dashes and underscores/);
  });

  it("says Reauthorize when the sign-in is rejected, shows why, and a test that fails stays visible", async () => {
    answers["GET /integrations"] = list({ health: "needs_reauth", reason: "Google rejected the saved sign-in (invalid_grant)" });
    answers["POST /integrations/google_drive/test"] = { ok: false, message: "The sign-in expired or was revoked. Reauthorize Google Drive, then test again." };
    const user = userEvent.setup();
    render(<IntegrationsSection />);
    expect(await screen.findByText("Needs reauthorization")).toBeTruthy();
    expect(screen.getByText(/invalid_grant/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^reauthorize$/i })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /test connection/i }));
    expect(await screen.findByText(/expired or was revoked/)).toBeTruthy();
  });

  it("shows the result when Google sends the browser back, then clears the address", async () => {
    window.history.replaceState(null, "", "/settings?integration=google_drive&status=state");
    render(<IntegrationsSection />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/expired or was already used/);
    expect(window.location.search).toBe("");
  });

  it("shows a key-based integration with a test but no Authorize button, and the result of the test", async () => {
    answers["GET /integrations"] = [{ id: "vidiq", name: "vidIQ", health: "unknown", authorize: "env", canTest: true, hint: "Keyword demand." }];
    answers["POST /integrations/vidiq/test"] = { ok: true, message: "vidIQ accepted the key. 164 credits left.", health: "healthy" };
    const user = userEvent.setup();
    render(<IntegrationsSection />);
    expect(await screen.findByText("Saved, not checked yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /authorize/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /test connection/i }));
    expect(await screen.findByText(/164 credits left/)).toBeTruthy();
    expect(screen.getByText("Healthy")).toBeTruthy();
  });

  it("offers a retry when the list can't load", async () => {
    answers["GET /integrations"] = new ApiError(500, {});
    render(<IntegrationsSection />);
    expect(await screen.findByRole("button", { name: /try again/i })).toBeTruthy();
  });
});

describe("integration words", () => {
  it("labels the button by whether a sign-in exists", () => {
    expect(authorizeLabel("not_set_up")).toBe("Authorize");
    expect(authorizeLabel("healthy")).toBe("Reauthorize");
    expect(authorizeLabel("needs_reauth")).toBe("Reauthorize");
  });
  it("turns every status the API can send into a sentence, and never echoes an unknown one", () => {
    expect(callbackMessage("google_drive", null)).toBeNull();
    expect(callbackMessage("youtube_analytics", "ok")).toMatchObject({ ok: true, text: expect.stringMatching(/YouTube/) });
    expect(callbackMessage("constructor", "ok")).toBeNull();
    expect(callbackMessage("google_drive", "ok")).toEqual({ ok: true, text: "Google Drive is authorized." });
    for (const s of ["denied", "state", "exchange", "no_refresh_token", "config"]) expect(callbackMessage("youtube_analytics", s)).toMatchObject({ ok: false, text: expect.stringMatching(/\w+ \w+/) });
    expect(callbackMessage("google_drive", "<script>alert(1)</script>")).toEqual({ ok: false, text: "Authorizing didn't finish. Try again." });
  });
});
