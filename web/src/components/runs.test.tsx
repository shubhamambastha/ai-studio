import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dashboard } from "@/components/dashboard";
import { RunHistory } from "@/components/run-history";
import { RunsList } from "@/components/runs-list";
import { useNotices } from "@/lib/notifications";
import type { RunSummary } from "@/lib/runs";

const gets: string[] = [];
let answers: Record<string, unknown>;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string) => {
    gets.push(path);
    if (path in answers) return answers[path];
    const key = Object.keys(answers).find((k) => k.endsWith("*") && path.startsWith(k.slice(0, -1)));
    return key ? answers[key] : undefined;
  }),
}));

const run = (over: Partial<RunSummary>): RunSummary => ({
  id: "r1", workspaceId: "w1", pipelineName: "youtube.ideas_to_script", pipelineTitle: "Ideas to script", status: "running",
  input: { topic: "Home server backups" }, budgetUsd: "0.5000", spentUsd: "0.0200", cancelRequested: false, error: null, createdAt: "2026-12-21T10:00:00Z", ...over,
});
const empty = { items: [], nextCursor: null };

beforeEach(() => {
  gets.length = 0;
  answers = {
    "/workspaces": [{ id: "w1", kind: "youtube", title: "YouTube", runningRuns: 1, pendingApprovals: 1 }],
    "/integrations": [{ id: "google_drive", name: "Google Drive", health: "needs_reauth", authorize: "app", canTest: true, hint: "" }],
    "/models*": { month: { calls: 7, inputTokens: 0, outputTokens: 0, costUsd: 0.4321 } },
    "/approvals?status=pending": [],
    "/runs*": empty,
  };
});
afterEach(cleanup);

// The buttons drawn as the primary action. There should be one on a screen.
const filled = () => [...document.querySelectorAll(".bg-primary[data-slot=button]")].map((b) => b.textContent!.trim());

it("dashboard: empty states when nothing has run yet", async () => {
  render(<Dashboard />);
  expect(await screen.findByRole("heading", { level: 1, name: "Nothing needs you right now" })).toBeTruthy();
  expect(await screen.findByText(/No runs yet. Start your first one from a pipeline/)).toBeTruthy();
  expect(filled()).toEqual(["New run"]);
  expect(await screen.findByText("$0.43")).toBeTruthy(); // spend this month, from GET /models
});

it("dashboard: decisions, problems and runs from the API, each linking to its real run", async () => {
  answers["/approvals?status=pending"] = [{ id: "ap1", runId: "r1", workspaceTitle: "YouTube", pipelineName: "youtube.ideas_to_script", runInput: { topic: "Backups" }, requestedAction: "gate_pick_idea", createdAt: new Date().toISOString() }];
  answers["/runs*"] = { items: [run({}), run({ id: "r2", status: "failed", input: { topic: "NAS" } })], nextCursor: null };
  render(<Dashboard />);
  expect(await screen.findByRole("heading", { level: 1, name: "1 decision is waiting for you" })).toBeTruthy();
  expect(screen.getByText("Pick idea")).toBeTruthy();
  expect(filled()).toEqual(["Review"]);
  expect(screen.getByText("Review").closest("a")?.getAttribute("href")).toBe("/runs/r1");
  expect(await screen.findByText("Google Drive: Needs reauthorization")).toBeTruthy();
  expect((await screen.findAllByRole("link", { name: "NAS" }))[0].getAttribute("href")).toBe("/runs/r2");
});

it("runs: sends the filters to GET /runs, and says when nothing matches", async () => {
  answers["/runs?limit=200"] = { items: [run({})], nextCursor: null };
  answers["/runs?limit=200&status=failed"] = empty;
  render(<RunsList />);
  expect((await screen.findByRole("link", { name: /Home server backups/ })).getAttribute("href")).toBe("/runs/r1");
  await userEvent.selectOptions(screen.getByLabelText("Status"), "failed");
  expect(await screen.findByText("No runs match these filters.")).toBeTruthy();
  expect(gets).toContain("/runs?limit=200&status=failed");
});

it("notifications: waiting approvals and failed runs", async () => {
  answers["/approvals?status=pending"] = [{ id: "ap1", runId: "r1", workspaceTitle: "YouTube", pipelineName: "p", runInput: { topic: "Backups" }, requestedAction: "gate_script", createdAt: "" }];
  answers["/runs?limit=200&status=failed"] = { items: [run({ id: "r2", status: "failed", input: { topic: "NAS" } })], nextCursor: null };
  const { result } = renderHook(() => useNotices());
  await waitFor(() => expect(result.current.items).toEqual([
    { id: "a-ap1", text: "Script for Backups, waiting for you", href: "/runs/r1", kind: "approval" },
    { id: "r-r2", text: "NAS failed", href: "/runs/r2", kind: "failure" },
  ]));
});

it("history: each step with its model calls, from GET /executions", async () => {
  answers["/runs/r1"] = { ...run({ status: "failed" }), steps: [], approvals: [], totals: {} };
  answers["/executions?runId=r1"] = {
    executions: [{ id: "s1", name: "idea_researcher", agentName: "Idea Researcher", status: "failed", attempts: 2, costUsd: "0.0184", error: "Length limit reached", durationMs: 4200,
      modelCalls: [{ id: "m1", provider: "openrouter", model: "deepseek/deepseek-v4.1-flash", inputTokens: 900, outputTokens: 300, costUsd: "0.0184", latencyMs: 4100, status: "error", errorClass: "length", promptHash: "h", promptChars: 5120 }],
      toolCalls: [] }],
    totals: { calls: 1, inputTokens: 900, outputTokens: 300, costUsd: "0.0184", errors: 1, byProvider: [{ provider: "openrouter", calls: 1, inputTokens: 900, outputTokens: 300, costUsd: "0.0184", errors: 1 }] },
  };
  render(<RunHistory id="r1" />);
  expect(await screen.findByText("Idea researcher")).toBeTruthy();
  expect(screen.getByText("Length limit reached")).toBeTruthy();
  expect(screen.getByText("openrouter · deepseek/deepseek-v4.1-flash")).toBeTruthy();
  expect(screen.getByText("openrouter: $0.02")).toBeTruthy();
});
