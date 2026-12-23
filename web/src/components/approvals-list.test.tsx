import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApprovalsList } from "@/components/approvals-list";

const posts: { path: string; body?: unknown }[] = [];
const answers: Record<string, unknown> = {
  "/approvals?status=pending&limit=200": [
    { id: "ap1", runId: "r1", runStatus: "waiting_approval", workspaceTitle: "YouTube", pipelineName: "youtube.ideas_to_script", runInput: { topic: "Backups" }, requestedAction: "gate_pick_idea", createdAt: new Date().toISOString() },
    { id: "ap2", runId: "r2", runStatus: "waiting_approval", workspaceTitle: "YouTube", pipelineName: "youtube.ideas_to_script", runInput: { topic: "NAS" }, requestedAction: "gate_script", createdAt: new Date().toISOString() },
    // Its run was cancelled at the gate. The API still lists it, and refuses a decision on it.
    { id: "ap3", runId: "r3", runStatus: "cancelled", workspaceTitle: "YouTube", pipelineName: "p", runInput: { topic: "Dead run" }, requestedAction: "gate_pick_idea", createdAt: new Date().toISOString() },
  ],
  "/approvals/ap1": { preview: { artifactId: "art1", step: "idea_researcher", rework: 0 } },
  "/approvals/ap2": { preview: { artifactId: "art2", step: "scriptwriter", rework: 0 } },
  "/artifacts/art1": { content: { ideas: [{ title: "Backups in a weekend", hook: "Start small." }, { title: "The 3-2-1 rule, explained" }] } },
  "/artifacts/art2": { content: { title: "NAS script" } },
};
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    if (o.method === "POST") { posts.push({ path, body: o.body }); return { run: { status: "running" } }; }
    return answers[path];
  }),
}));

afterEach(cleanup);

it("lists pending approvals, and each decision is sent to the API and leaves the list", async () => {
  const user = userEvent.setup();
  render(<ApprovalsList />);
  const [pick, script] = (await screen.findAllByRole("listitem")).map((li) => within(li));
  expect(screen.queryByText(/Dead run/)).toBeNull();

  // A "pick one" gate: the owner picks an idea, and approving sends it as the choice.
  await user.click(await pick.findByLabelText(/The 3-2-1 rule/));
  await user.click(pick.getByRole("button", { name: /approve/i }));
  expect(posts).toEqual([{ path: "/approvals/ap1/decision", body: { decision: "approved", note: undefined, choice: "The 3-2-1 rule, explained" } }]);
  await waitFor(() => expect(screen.queryByText("Pick idea")).toBeNull());

  // Rejecting needs a note, which goes with the decision.
  await user.type(await script.findByLabelText(/note/i), "Shorter intro");
  await user.click(script.getByRole("button", { name: /reject with note/i }));
  expect(posts[1]).toEqual({ path: "/approvals/ap2/decision", body: { decision: "rejected", note: "Shorter intro" } });
  expect(await screen.findByText("Nothing needs you right now.")).toBeTruthy();
});
