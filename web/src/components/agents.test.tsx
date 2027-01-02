import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AgentEditor, blankForm, formOf } from "@/components/agent-editor";
import { AgentsList } from "@/components/agents-list";
import { ApiError } from "@/lib/api";
import type { Agent } from "@/lib/agents";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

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

const agent: Agent = {
  id: "ag1", workspaceId: "w1", name: "Idea Researcher", purpose: "Finds video ideas", provider: "anthropic", model: "claude-sonnet-5-5", enabled: true,
  systemPrompt: "You find ideas.", temperature: 0.2, maxOutputTokens: 2048, allowedTools: ["memory_read", "web_search"], memoryScope: "workspace",
  outputSchema: "ideas", providerOptions: {}, executionPermissions: { externalWrites: false, network: false },
};

beforeEach(() => {
  calls.length = 0;
  push.mockClear();
  answers = {
    "GET /workspaces": [{ id: "w1", kind: "youtube", title: "YouTube", runningRuns: 0, pendingApprovals: 0 }],
    "GET /models": { models: [{ model: "anthropic/claude-sonnet-5.5" }] },
  };
});
afterEach(cleanup);

it("lists agents from the API and disables one with a PATCH", async () => {
  answers["GET /agents"] = [agent];
  answers["PATCH /agents/ag1"] = {};
  render(<AgentsList />);
  expect((await screen.findAllByText("Idea Researcher")).length).toBeGreaterThan(0);
  expect(screen.getAllByText("Anthropic · claude-sonnet-5-5").length).toBeGreaterThan(0);
  await userEvent.click(screen.getAllByRole("button", { name: "Disable" })[0]);
  expect(calls.at(-1)).toEqual({ path: "/agents/ag1", method: "PATCH", body: { enabled: false } });
  expect((await screen.findAllByText("Disabled")).length).toBeGreaterThan(0);
});

it("says which model agents really use while the sidebar's pick replaces their own", async () => {
  answers["GET /agents"] = [agent];
  answers["GET /models"] = { active: "deepseek/deepseek-v4.1-flash", models: [] };
  render(<AgentsList />);
  expect((await screen.findByRole("note")).textContent).toMatch(/Every agent runs on deepseek\/deepseek-v4.1-flash right now/);
});

it("says when there are no agents yet", async () => {
  answers["GET /agents"] = [];
  render(<AgentsList />);
  expect(await screen.findByText("No agents yet.")).toBeTruthy();
});

it("creates an agent with the API's field names", async () => {
  answers["POST /agents"] = { ...agent, id: "new1" };
  const user = userEvent.setup();
  render(<AgentEditor initial={blankForm} />);
  await screen.findAllByRole("option", { name: "YouTube" });
  await user.selectOptions(screen.getByLabelText("Workspace"), "w1");
  await user.type(screen.getByLabelText("Name"), "Hook Writer");
  await user.type(screen.getByLabelText("Purpose"), "Writes hooks");
  await user.type(screen.getByLabelText("Model"), "anthropic/claude-sonnet-5.5");
  await user.type(screen.getByLabelText("What the agent should do"), "Write three hooks.");
  await user.click(screen.getByLabelText(/Read memory/));
  await user.click(screen.getByRole("button", { name: "Create agent" }));
  expect(calls.at(-1)).toEqual({ path: "/agents", method: "POST", body: {
    workspaceId: "w1", name: "Hook Writer", purpose: "Writes hooks", systemPrompt: "Write three hooks.", provider: "openrouter",
    model: "anthropic/claude-sonnet-5.5", temperature: 0.2, maxOutputTokens: 2048, allowedTools: ["memory_read"], outputSchema: null,
    providerOptions: {}, executionPermissions: { externalWrites: false, network: false },
  } });
  expect(push).toHaveBeenCalledWith("/agents/new1");
});

const draft = {
  name: "Hook Writer", purpose: "Writes hooks", systemPrompt: "You write hooks.", provider: "openrouter", model: "anthropic/claude-sonnet-5.6",
  temperature: 0.7, maxOutputTokens: 2000, allowedTools: ["memory_read"], outputSchema: null,
};
async function describeAgent(user: ReturnType<typeof userEvent.setup>) {
  render(<AgentEditor initial={blankForm} />);
  await screen.findAllByRole("option", { name: "YouTube" });
  await user.selectOptions(screen.getByLabelText("Workspace for this agent"), "w1");
  await user.type(screen.getByLabelText("What should this agent do?"), "Writes five hooks for an idea");
}

it("fills the form from a description and saves nothing until Create agent", async () => {
  answers["POST /agents/drafts"] = { id: "d1" };
  answers["GET /agents/drafts/d1"] = { status: "done", draft };
  answers["POST /agents"] = { ...agent, id: "new1" };
  const user = userEvent.setup();
  await describeAgent(user);
  await user.click(screen.getByRole("button", { name: "Draft agent" }));
  await screen.findByText(/The form below is filled in/);
  expect(calls.find((c) => c.method === "POST")?.body).toEqual({ workspaceId: "w1", description: "Writes five hooks for an idea" });
  expect(calls.some((c) => c.path === "/agents")).toBe(false);
  await user.click(screen.getByRole("button", { name: "Create agent" }));
  expect(calls.at(-1)).toEqual({ path: "/agents", method: "POST", body: {
    workspaceId: "w1", ...draft, providerOptions: {}, executionPermissions: { externalWrites: false, network: false },
  } });
});

it("asks before a draft replaces typed work, and keeps the description when drafting fails", async () => {
  answers["POST /agents/drafts"] = { id: "d1" };
  answers["GET /agents/drafts/d1"] = { status: "failed", error: "Out of credits" };
  const user = userEvent.setup();
  await describeAgent(user);
  await user.type(screen.getByLabelText("Name"), "Mine");
  await user.click(screen.getByRole("button", { name: "Draft agent" }));
  expect(calls.some((c) => c.method === "POST")).toBe(false);
  await user.click(await screen.findByRole("button", { name: "Replace" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Out of credits");
  expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Mine");
  expect((screen.getByLabelText("What should this agent do?") as HTMLTextAreaElement).value).toBe("Writes five hooks for an idea");
});

it("an edit sends only what changed, and the API's errors land on their fields", async () => {
  answers["PATCH /agents/ag1"] = new ApiError(400, { code: "AGENT_MODEL_NOT_ALLOWED", message: "Not in the registry", fields: { model: "Unknown model for anthropic: nope" } });
  const user = userEvent.setup();
  render(<AgentEditor agentId="ag1" initial={formOf(agent)} />);
  await user.clear(screen.getByLabelText("Model"));
  await user.type(screen.getByLabelText("Model"), "nope");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(calls.at(-1)).toEqual({ path: "/agents/ag1", method: "PATCH", body: { model: "nope" } });
  expect((await screen.findByRole("alert")).textContent).toBe("Unknown model for anthropic: nope");
  expect(push).not.toHaveBeenCalled();
});
