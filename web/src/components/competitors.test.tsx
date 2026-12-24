import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Competitors } from "@/components/competitors";
import { ApiError } from "@/lib/api";
import { isReference, length } from "@/lib/competitors";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const calls: { path: string; method: string; body?: unknown }[] = [];
let saved: { id: string; channelId: string; title: string; handle: string | null }[];
let searchError: ApiError | null;
const video = (n: number, seconds: number) => ({ id: `video${n}`, url: `https://www.youtube.com/watch?v=video${n}`, title: `Video ${n}`, publishedAt: "2026-11-01T00:00:00Z", durationSeconds: seconds, viewCount: 1000 * (10 - n) });
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    const method = o.method ?? "GET";
    calls.push({ path, method, body: o.body });
    if (path === "/workspaces") return [{ id: "w1", kind: "youtube", title: "YouTube" }];
    if (path === "/pipelines") return [{ id: "p1", name: "youtube.competitor_ideas", title: "Ideas from competitor videos", inputSchema: { required: ["videos", "targetMinutes"], properties: { videos: { type: "array", title: "Videos to learn from" }, targetMinutes: { type: "integer", default: 10 } } } }];
    if (path === "/runs") return { id: "run-7" };
    if (path.startsWith("/competitors/search")) { if (searchError) throw searchError; return [{ id: "UCx", title: "Rival", description: "" }]; }
    if (path.includes("/videos")) return { channel: { title: "Rival", url: "https://www.youtube.com/channel/UCx" }, videos: [1, 2, 3, 4, 5, 6].map((n) => video(n, 600)).concat(video(7, 40)) };
    if (method === "POST") { const c = { id: "c1", channelId: "UCx", title: "Rival", handle: "@rival" }; saved = [c]; return c; }
    if (method === "DELETE") { saved = []; return undefined; }
    return saved;
  }),
}));

beforeEach(() => { calls.length = 0; saved = []; searchError = null; push.mockClear(); });
afterEach(cleanup);

it("finds a channel by name, adds it, and turns picked videos into a run", async () => {
  const user = userEvent.setup();
  render(<Competitors />);
  await user.type(await screen.findByLabelText("Add a channel"), "rival");
  await user.click(screen.getByRole("button", { name: "Search" }));
  await user.click(await screen.findByRole("button", { name: "Add Rival" }));
  expect(calls).toContainEqual({ path: "/competitors", method: "POST", body: { workspaceId: "w1", channel: "UCx" } });

  await screen.findByText("Video 1");
  expect(screen.queryByText("Video 7")).toBeNull(); // 40 seconds long: hidden until asked for
  for (const n of [1, 2, 3, 4, 5]) await user.click(screen.getByRole("checkbox", { name: new RegExp(`Video ${n}`) }));
  expect((screen.getByRole("checkbox", { name: /Video 6/ }) as HTMLInputElement).disabled).toBe(true); // five is the limit
  for (const n of [3, 4, 5]) await user.click(screen.getByRole("checkbox", { name: new RegExp(`Video ${n}`) }));

  await user.click(screen.getByRole("button", { name: "Get ideas" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /start run/i }));
  expect(calls.at(-1)).toEqual({ path: "/runs", method: "POST", body: { pipelineId: "p1", input: { videos: ["https://www.youtube.com/watch?v=video1", "https://www.youtube.com/watch?v=video2"], targetMinutes: 10 } } });
  expect(push).toHaveBeenCalledWith("/runs/run-7");
});

it("adds a link without searching, asks before removing, and shows why YouTube failed", async () => {
  const user = userEvent.setup();
  render(<Competitors />);
  const box = await screen.findByLabelText("Add a channel");
  searchError = new ApiError(422, { message: "YouTube is not set up." });
  await user.type(box, "rival{Enter}");
  expect((await screen.findByRole("alert")).textContent).toBe("YouTube is not set up.");
  await user.clear(box);
  await user.type(box, "youtube.com/@rival{Enter}");
  await user.click(await screen.findByRole("button", { name: "Remove Rival" }));
  expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  await user.click(await screen.findByRole("button", { name: "Remove" }));
  expect(await screen.findByText(/Add a channel to see/)).toBeTruthy();
});

it("tells references from names, and formats lengths", () => {
  expect(["@a", "https://www.youtube.com/@a", "UC" + "a".repeat(22)].every(isReference)).toBe(true);
  expect(["Marques Brownlee", "UCLA"].some(isReference)).toBe(false);
  expect([length(65), length(3723), length(undefined)]).toEqual(["1:05", "1:02:03", ""]);
});
