import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Onboarding } from "@/components/onboarding";
import { SettingsView } from "@/components/settings-view";
import { ApiError } from "@/lib/api";

const calls: { path: string; method?: string; body?: unknown }[] = [];
let answers: Record<string, unknown>;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    calls.push({ path, ...o });
    const a = answers[`${o.method ?? "GET"} ${path}`];
    if (a instanceof Error) throw a;
    return a;
  }),
}));

beforeEach(() => {
  calls.length = 0;
  answers = {
    "GET /auth/me": { user: { id: "owner", role: "owner" } },
    "GET /models": { active: "deepseek/deepseek-v4.1-flash", configured: true, last: null, models: [] },
    "GET /settings": {
      providers: [{ id: "anthropic", configured: false }, { id: "openrouter", configured: true }],
      approvalPolicies: [{ id: "p1", actionType: "clickup.create_tasks", requiresApproval: false, workspaceTitle: null }, { id: "p2", actionType: "new.action", requiresApproval: true, workspaceTitle: "YouTube" }],
      budgets: { defaultRunUsd: "3.50", maxRunUsd: "25.00" },
    },
    "GET /integrations": [],
    "GET /workspaces": [{ id: "w1", kind: "youtube", title: "YouTube", runningRuns: 0, pendingApprovals: 0 }, { id: "w2", kind: "product", title: "Product Studio", runningRuns: 0, pendingApprovals: 0 }],
  };
});
afterEach(cleanup);

it("settings: the account and provider key come from the API, and nothing offers a change the API can't save", async () => {
  render(<SettingsView />);
  expect((await screen.findByText(/Signed in as/)).textContent).toMatch(/Signed in as owner/);
  expect(await screen.findByText("Key is set")).toBeTruthy();
  expect(screen.queryByText(/deepseek/)).toBeNull(); // the sidebar shows the model on every page
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
});

it("settings: keys, approval policies and budgets are the server's real ones", async () => {
  render(<SettingsView />);
  const rowOf = async (name: string) => (await screen.findByText(name)).closest("li")!.textContent;
  expect(await rowOf("OpenRouter")).toMatch(/Key is set/);
  expect(await rowOf("Anthropic")).toMatch(/No key set/);
  expect(await rowOf("Create ClickUp tasks")).toMatch(/Automatic/);
  expect(await rowOf("new.action (YouTube only)")).toMatch(/Asks you/);
  expect(await screen.findByText("$3.50")).toBeTruthy();
  expect(screen.getByText("$25.00")).toBeTruthy();
});

it("onboarding: the brand note is saved once as a memory, and a failure keeps the text", async () => {
  const user = userEvent.setup();
  render(<Onboarding />);
  await user.click(await screen.findByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.selectOptions(screen.getByLabelText("Workspace"), "w2");
  await user.type(screen.getByLabelText("Voice and tone"), "Calm and practical.");

  answers["POST /memories"] = new ApiError(503, {});
  await user.click(screen.getByRole("button", { name: "Continue" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/server had a problem/i);
  expect((screen.getByLabelText("Voice and tone") as HTMLTextAreaElement).value).toBe("Calm and practical.");

  answers["POST /memories"] = { id: "m1" };
  await user.click(screen.getByRole("button", { name: "Continue" }));
  expect(await screen.findByText("Know the rules it runs by")).toBeTruthy();
  expect(calls.filter((c) => c.method === "POST").at(-1)).toEqual({ path: "/memories", method: "POST", body: { workspaceId: "w2", kind: "brand", content: "Calm and practical." } });

  await user.click(screen.getByRole("button", { name: "Back" }));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByText("Brand voice saved for Product Studio")).toBeTruthy();
  expect(calls.filter((c) => c.method === "POST")).toHaveLength(2); // the failed try and the one save
});
