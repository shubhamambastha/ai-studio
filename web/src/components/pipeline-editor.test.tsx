import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PipelineEdit, PipelineEditor } from "@/components/pipeline-editor";
import { ApiError } from "@/lib/api";
import { place } from "@/lib/pipelines";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const writes: { path: string; method?: string; body?: unknown }[] = [];
let answer: unknown;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    if (path === "/workspaces") return [{ id: "w1", kind: "youtube", title: "YouTube", runningRuns: 0, pendingApprovals: 0 }];
    if (path.startsWith("/agents")) return ["Researcher", "Writer", "Off"].map((name) => ({ id: name, workspaceId: "w1", name, purpose: "p", provider: "openrouter", model: "m", enabled: name !== "Off" }));
    if (path === "/pipelines/b1") return { id: "b1", workspaceId: "w1", name: "youtube.ideas_to_script", title: "Ideas", version: 1, description: null, steps: null, inputSchema: { required: ["topic"], properties: { topic: { type: "string" } } } };
    writes.push({ path, ...o });
    if (answer instanceof Error) throw answer;
    return answer;
  }),
}));

beforeEach(() => { writes.length = 0; push.mockClear(); answer = { id: "p9" }; });
afterEach(cleanup);

const steps = () => within(screen.getByRole("list", { name: "Steps in order" })).getAllByRole("listitem").map((li) => li.textContent?.match(/\d\. (Researcher|Writer)/)?.[0]);

async function fill() {
  const user = userEvent.setup();
  render(<PipelineEditor />);
  await screen.findByRole("option", { name: "YouTube" });
  await user.selectOptions(screen.getByLabelText("Workspace"), "w1");
  await user.type(screen.getByLabelText("Name"), "My flow");
  await user.click(await screen.findByRole("button", { name: "Add Writer" }));
  return user;
}

it("builds steps by button and by drag, and saves them in order", async () => {
  const user = await fill();
  expect(screen.queryByRole("button", { name: "Add Off" })).toBeNull(); // a disabled agent can't run
  const dataTransfer = { setData: () => {}, effectAllowed: "" };
  const target = screen.getByText("1. Writer").closest("li")!;
  target.getBoundingClientRect = () => ({ top: 100, height: 40 }) as DOMRect;
  fireEvent.dragStart(screen.getByRole("button", { name: "Add Researcher" }).closest("li")!, { dataTransfer });
  fireEvent.dragOver(target, { clientY: 105, dataTransfer }); // the top half: before Writer
  fireEvent.drop(target, { dataTransfer });
  expect(steps()).toEqual(["1. Researcher", "2. Writer"]);
  await user.click(screen.getByRole("button", { name: "Move Writer up" }));
  await user.click(screen.getByRole("button", { name: "Move Writer down" }));
  await user.click(screen.getAllByRole("checkbox", { name: "Wait for my approval" })[0]);
  await user.click(screen.getByRole("button", { name: "Create pipeline" }));

  expect(JSON.parse(JSON.stringify(writes))).toEqual([{
    path: "/pipelines", method: "POST",
    body: {
      workspaceId: "w1", title: "My flow", description: "", inputs: [{ label: "Topic", kind: "text", required: true }],
      steps: [{ agent: "Researcher", approve: true }, { agent: "Writer", approve: false }],
    },
  }]);
  expect(push).toHaveBeenCalledWith("/pipelines/p9");
});

it("shows the API's error on the step it names, and keeps the form", async () => {
  const user = await fill();
  answer = new ApiError(400, { code: "PIPELINE_INVALID", message: "The pipeline is not valid.", fields: { "steps.0.agent": "Writer is disabled." } });
  await user.click(screen.getByRole("button", { name: "Create pipeline" }));
  expect(await screen.findByText("Writer is disabled.")).toBeTruthy();
  expect(steps()).toEqual(["1. Writer"]);
  expect(push).not.toHaveBeenCalled();
});

it("editing a built-in pipeline saves a filled-in copy as a new one", async () => {
  const user = userEvent.setup();
  render(<PipelineEdit id="b1" />);
  await user.click(await screen.findByRole("button", { name: "Create pipeline" }));
  expect(JSON.parse(JSON.stringify(writes))).toMatchObject([{
    path: "/pipelines", method: "POST",
    body: {
      workspaceId: "w1", title: "Ideas (copy)", inputs: [{ label: "Topic", kind: "text", required: true }],
      steps: [{ agent: "Idea Researcher", approve: true }, { agent: "Competitor Analyst", approve: false }, { agent: "Scriptwriter", approve: true }],
    },
  }]);
});

it("place moves a row down, up and nowhere, and inserts a new one", () => {
  const [a, b, c, n] = ["a", "b", "c", "n"].map((k) => ({ k }));
  const at = (what: number | { k: string }, i: number) => place([a, b, c], what, i).map((r) => r.k).join("");
  expect([at(0, 2), at(0, 3), at(2, 0), at(1, 1), at(1, 2), at(n, 1), at(n, 3)]).toEqual(["bac", "bca", "cab", "abc", "abc", "anbc", "abcn"]);
});
