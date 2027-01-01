import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LiveRun } from "@/components/run-live";
import type { Run } from "@/lib/runs";
import { ApiError } from "@/lib/api";

const posts: { path: string; body?: unknown }[] = [];
let answers: Record<string, unknown>;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    if (o.method === "POST") { posts.push({ path, body: o.body }); return {}; }
    const a = answers[path];
    if (a instanceof Error) throw a;
    return a;
  }),
}));

// Shaped like the real runs 0bb6bb65 (waiting at the idea pick) and d3688210 (failed), as GET /runs/:id returns them.
const step = { id: "s1", name: "idea_researcher", attempts: 1, model: "deepseek/deepseek-v4.1-flash", inputTokens: 900, outputTokens: 300, costUsd: "0.0201", error: null };
const run = (over: Partial<Run>): Run => ({
  id: "r1", workspaceId: "w1", pipelineName: "youtube.ideas_to_script", pipelineTitle: "Ideas to script", status: "waiting_approval",
  input: { topic: "Home server backups" }, budgetUsd: "0.5000", spentUsd: "0.0200", cancelRequested: false, error: null,
  createdAt: "2026-12-21T10:00:00Z", steps: [{ ...step, status: "done" }],
  approvals: [{ id: "ap1", requestedAction: "gate_pick_idea", decision: "pending", createdAt: "2026-12-21T10:01:00Z" }],
  totals: { modelCalls: 1, toolCalls: 2, inputTokens: 900, outputTokens: 300 }, ...over,
});

beforeEach(() => {
  posts.length = 0;
  answers = {
    "/workspaces": [{ id: "w1", kind: "youtube", title: "YouTube", runningRuns: 0, pendingApprovals: 1 }],
    "/runs/r1": run({}),
    "/approvals/ap1": { preview: { artifactId: "art1", rework: 0 } },
    "/artifacts/art1": { content: { ideas: [{ title: "Backups in a weekend" }, { title: "The 3-2-1 rule, explained" }] } },
  };
});
afterEach(cleanup);

it("shows a waiting run, and deciding its gate there resumes it", async () => {
  const user = userEvent.setup();
  render(<LiveRun id="r1" />);
  expect(await screen.findByRole("heading", { name: "Home server backups" })).toBeTruthy();
  expect(screen.getByText(/YouTube · Ideas to script · \$0\.02 of \$0\.50/)).toBeTruthy();
  expect(screen.getByText("Idea researcher")).toBeTruthy();
  expect(screen.getByText("deepseek/deepseek-v4.1-flash · $0.02")).toBeTruthy();

  answers["/runs/r1"] = run({ status: "running", approvals: [] });
  await user.click(await screen.findByLabelText("The 3-2-1 rule, explained"));
  await user.click(screen.getByRole("button", { name: /approve/i }));
  expect(posts).toEqual([{ path: "/approvals/ap1/decision", body: { decision: "approved", note: undefined, choice: "The 3-2-1 rule, explained" } }]);
  expect(await screen.findByText("Running")).toBeTruthy(); // refetched after the decision
  expect(screen.queryByText("Pick idea")).toBeNull();
});

it("explains a failed run and retries the step it stopped at", async () => {
  answers["/runs/r2"] = run({ id: "r2", status: "failed", approvals: [], error: "Could not parse response content as the length limit was reached",
    steps: [{ ...step, status: "failed", error: "Could not parse response content as the length limit was reached" }] });
  const user = userEvent.setup();
  render(<LiveRun id="r2" />);
  expect(await screen.findByText("Idea researcher failed")).toBeTruthy();
  expect(screen.getByText(/length limit was reached/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull(); // a finished run can't be cancelled

  await user.click(screen.getByRole("button", { name: "Retry step" }));
  await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Retry step" }));
  expect(posts).toEqual([{ path: "/runs/r2/steps/s1/retry", body: undefined }]);
});

it("leads a finished run with its newest output, and links the earlier ones", async () => {
  answers["/runs/r3"] = run({ id: "r3", status: "done", approvals: [] });
  answers["/artifacts?limit=200&runId=r3"] = { items: [
    { id: "a2", kind: "script", title: "The 3-2-1 rule", approved: true }, { id: "a1", kind: "idea_list", title: "Home server backups", approved: true },
  ], nextCursor: null };
  render(<LiveRun id="r3" />);
  expect(await screen.findByRole("heading", { name: "The 3-2-1 rule" })).toBeTruthy();
  expect(screen.getByText("Open output").closest("a")?.getAttribute("href")).toBe("/artifacts/a2");
  expect(screen.getByRole("link", { name: "Idea list" }).getAttribute("href")).toBe("/artifacts/a1");
});

it("says so when the run doesn't exist", async () => {
  answers["/runs/nope"] = new ApiError(404, { message: "Run not found" });
  render(<LiveRun id="nope" />);
  expect(await screen.findByText("We can't find that page")).toBeTruthy();
});
