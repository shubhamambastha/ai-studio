import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { RunEdit } from "@/components/run-edit";
import { WorkspaceHome } from "@/components/workspace-home";
import { ApiError } from "@/lib/api";

let answers: Record<string, unknown>;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string) => {
    const a = answers[path];
    if (a instanceof Error) throw a;
    return a;
  }),
}));

const plans = "/artifacts?limit=200&runId=r1&kind=cut_plan";
beforeEach(() => {
  answers = {
    "/runs/r1": { id: "r1", input: { topic: "Rack tour" }, pipelineName: "p", pipelineTitle: null },
    [plans]: { items: [], nextCursor: null },
  };
});
afterEach(cleanup);

it("editing: an empty state when the run has no cut plan", async () => {
  render(<RunEdit id="r1" />);
  expect(await screen.findByText(/no cut plan yet/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Rack tour: editing" })).toBeTruthy();
});

it("editing: the run's latest cut plan, and links to earlier ones", async () => {
  answers[plans] = { items: [{ id: "a2", approved: true, createdAt: "2026-12-22T10:00:00Z" }, { id: "a1", approved: false, createdAt: "2026-12-21T10:00:00Z" }], nextCursor: null };
  answers["/artifacts/a2"] = { id: "a2", content: { cuts: [{ reason: "Keep the hook" }] } };
  render(<RunEdit id="r1" />);
  expect(await screen.findByText("Keep the hook")).toBeTruthy();
  expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toContain("/artifacts/a1");
});

it("workspace home: a failed load is shown as a failure, not as an empty workspace", async () => {
  answers = {
    "/workspaces": [{ id: "w1", kind: "youtube", title: "YouTube", runningRuns: 0, pendingApprovals: 0 }],
    "/pipelines": [], "/memories?workspaceId=w1&kind=brand": [],
    "/runs?limit=200": new ApiError(503, {}), "/artifacts?limit=200": { items: [], nextCursor: null },
  };
  render(<WorkspaceHome title="YouTube" kinds={["youtube"]} blurb="" />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't load the runs/);
  expect(screen.queryByText(/No runs yet/)).toBeNull();
  expect(await screen.findByText("Artifacts appear here after a run.")).toBeTruthy();
});
