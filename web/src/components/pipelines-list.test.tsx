import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { PipelinesList } from "@/components/pipelines-list";
import { ApiError } from "@/lib/api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const pipeline = (id: string, workspaceId: string, title: string) => ({ id, workspaceId, title, name: id, version: 1, description: null, inputSchema: {} });
const spaces = [["w1", "youtube", "YouTube"], ["w2", "instagram", "Instagram"], ["w3", "product", "Product Studio"]].map(([id, kind, title]) => ({ id, kind, title, runningRuns: 0, pendingApprovals: 0 }));
let workspaces: unknown;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string) => {
    if (path === "/pipelines") return [pipeline("p1", "w2", "Drafts"), pipeline("p2", "w1", "Ideas"), pipeline("p3", "w1", "Script")];
    if (workspaces instanceof Error) throw workspaces;
    return workspaces;
  }),
}));
afterEach(cleanup);

it("groups pipelines by workspace and leaves out empty workspaces", async () => {
  workspaces = spaces;
  render(<PipelinesList />);
  const youtube = await screen.findByRole("region", { name: "YouTube" });
  expect(within(youtube).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Ideas", "Script"]);
  expect(within(screen.getByRole("region", { name: "Instagram" })).getByText("Drafts")).toBeTruthy();
  expect(screen.queryByText("Product Studio")).toBeNull();
});

it("one workspace's home shows its cards without a group heading", async () => {
  workspaces = spaces;
  render(<PipelinesList kinds={["youtube"]} />);
  expect(await screen.findByText("Ideas")).toBeTruthy();
  expect(screen.queryByText("Drafts")).toBeNull();
  expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
});

it("still shows every pipeline when the workspaces can't load", async () => {
  workspaces = new ApiError(500);
  render(<PipelinesList />);
  expect(await screen.findByText("Ideas")).toBeTruthy();
  expect(screen.getByText("Drafts")).toBeTruthy();
});
