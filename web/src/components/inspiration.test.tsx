import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Inspiration } from "@/components/inspiration";
import { ApiError } from "@/lib/api";
import { isReference, isVideoLink, length, runNotes, times } from "@/lib/inspiration";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const calls: { path: string; method: string; body?: unknown }[] = [];
let saved: { id: string; channelId: string; title: string; handle: string | null }[];
let likes: Record<string, unknown>[];
let uploads: ReturnType<typeof video>[];
let scores: boolean;
let searchError: ApiError | null;
let refreshError: ApiError | null;
const video = (n: number, seconds: number) => ({ id: `video${n}`, url: `https://www.youtube.com/watch?v=video${n}`, title: `Video ${n}`, publishedAt: "2026-11-01T00:00:00Z", durationSeconds: seconds, viewCount: 1000 * (10 - n) });
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    const method = o.method ?? "GET";
    calls.push({ path, method, body: o.body });
    if (path === "/workspaces") return [{ id: "w1", kind: "youtube", title: "YouTube" }];
    if (path === "/pipelines") return [{ id: "p1", name: "youtube.competitor_ideas", title: "Ideas from competitor videos", inputSchema: { required: ["videos", "targetMinutes"], properties: { videos: { type: "array", title: "Videos to learn from" }, targetMinutes: { type: "integer", default: 10 }, notes: { type: "string", maxLength: 2000 } } } }];
    if (path === "/runs") return { id: "run-7" };
    if (path.startsWith("/competitors/search")) { if (searchError) throw searchError; return [{ id: "UCx", title: "Rival", description: "" }]; }
    if (path.startsWith("/liked-videos")) {
      const { video: link, note } = (o.body ?? {}) as { video?: string; note?: string };
      if (method === "POST") { const id = link!.slice(-6); likes = [{ ...video(Number(id.at(-1)), 600), boomScore: 6.24, viewsPerSubscriber: 3.1, engagementRate: 0.041, channelTitle: "Rival", likedId: "l1", note: "" }, ...likes]; return {}; }
      if (method === "PATCH") { likes = likes.map((l) => ({ ...l, note })); return {}; }
      if (method === "DELETE") { likes = []; return undefined; }
      return { scores, videos: likes };
    }
    if (path.includes("/videos")) return { scores, savedAt: "2026-12-30T15:00:00Z", channel: { title: "Rival", url: "https://www.youtube.com/channel/UCx" }, videos: uploads };
    if (path === "/competitors/refresh") { if (refreshError) throw refreshError; return undefined; }
    if (method === "POST") { const c = { id: "c1", channelId: "UCx", title: "Rival", handle: "@rival" }; saved = [c]; return c; }
    if (method === "DELETE") { saved = []; return undefined; }
    return saved;
  }),
}));

beforeEach(() => { uploads = [1, 2, 3, 4, 5, 6].map((n) => video(n, 600)).concat(video(7, 40)); calls.length = 0; saved = []; likes = []; scores = true; searchError = null; refreshError = null; push.mockClear(); });
afterEach(cleanup);

it("finds a channel by name, adds it, and turns picked videos into a run", async () => {
  const user = userEvent.setup();
  render(<Inspiration />);
  await user.type(await screen.findByLabelText("Add a channel or video"), "rival");
  await user.click(screen.getByRole("button", { name: "Search" }));
  await user.click(await screen.findByRole("button", { name: "Add Rival" }));
  expect(calls).toContainEqual({ path: "/competitors", method: "POST", body: { workspaceId: "w1", channel: "UCx" } });

  await screen.findByText("Video 1");
  expect(screen.getByText("Video 7")).toBeTruthy(); // 40 seconds long: shown until only long ones are asked for
  await user.selectOptions(screen.getByLabelText("Show"), "Over 3 minutes");
  expect(screen.queryByText("Video 7")).toBeNull();
  for (const n of [1, 2, 3, 4, 5]) await user.click(screen.getByRole("checkbox", { name: new RegExp(`Video ${n}`) }));
  expect((screen.getByRole("checkbox", { name: /Video 6/ }) as HTMLInputElement).disabled).toBe(true); // five is the limit
  for (const n of [3, 4, 5]) await user.click(screen.getByRole("checkbox", { name: new RegExp(`Video ${n}`) }));

  await user.click(screen.getByRole("button", { name: "Generate ideas" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /start run/i }));
  expect(calls.at(-1)).toEqual({ path: "/runs", method: "POST", body: { pipelineId: "p1", input: { videos: ["https://www.youtube.com/watch?v=video1", "https://www.youtube.com/watch?v=video2"], targetMinutes: 10 } } });
  expect(push).toHaveBeenCalledWith("/runs/run-7");
});

it("adds a link without searching, asks before removing, and shows why YouTube failed", async () => {
  const user = userEvent.setup();
  render(<Inspiration />);
  const box = await screen.findByLabelText("Add a channel or video");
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

it("saves a video link with a note, shows its numbers, and hands the note to the run", async () => {
  const user = userEvent.setup();
  render(<Inspiration />);
  await user.type(await screen.findByLabelText("Add a channel or video"), "youtu.be/video2{Enter}");
  expect(calls).toContainEqual({ path: "/liked-videos", method: "POST", body: { workspaceId: "w1", video: "youtu.be/video2" } });
  expect(await screen.findByText(/6.2× its channel/)).toBeTruthy();
  expect(screen.getByText("Booming")).toBeTruthy();
  expect(screen.getByText("3.1 views per subscriber · 4.1% engagement")).toBeTruthy();
  await user.type(screen.getByLabelText("What you like about Video 2"), "the opening");
  await user.click(screen.getByRole("button", { name: "Save note" }));
  await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Save note" })).toBeNull());
  await user.click(screen.getByRole("checkbox", { name: /Video 2/ }));
  await user.click(screen.getByRole("button", { name: "Generate ideas" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /start run/i }));
  expect(calls.at(-1)!.body).toEqual({ pipelineId: "p1", input: { videos: ["https://www.youtube.com/watch?v=video2"], targetMinutes: 10, notes: "\"Video 2\": 6.2 times its channel's usual views (this studio's estimate). I like: the opening" } });
});

it("picks a channel's 3 biggest, saves one of its videos, and says when scores are off", async () => {
  const user = userEvent.setup();
  saved = [{ id: "c1", channelId: "UCx", title: "Rival", handle: null }];
  scores = false;
  render(<Inspiration />);
  await user.click(await screen.findByRole("button", { name: "Pick its 3 biggest" }));
  expect(screen.getByText("3 of 5 picked")).toBeTruthy();
  expect((screen.getByRole("checkbox", { name: /Video 3/ }) as HTMLInputElement).checked).toBe(true);
  expect(screen.getByText(/Boom scores are off/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Save Video 4" }));
  expect(await screen.findByRole("button", { name: "Video 4 is saved" })).toBeTruthy();
});

it("shows the newest upload first, and Refresh asks YouTube again", async () => {
  const user = userEvent.setup();
  saved = [{ id: "c1", channelId: "UCx", title: "Rival", handle: null }];
  render(<Inspiration />);
  await screen.findByText("Video 1");
  const first = () => screen.getAllByRole("checkbox")[0].closest("label")!.textContent;
  uploads = [...uploads, { ...video(8, 60), publishedAt: "2026-12-30T14:00:11Z" }]; // new on YouTube, and the least viewed
  await user.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByText("Video 8")).toBeTruthy();
  expect(calls).toContainEqual({ path: "/competitors/refresh", method: "POST", body: { workspaceId: "w1" } });
  expect(screen.getByText(/^Updated Dec 3/)).toBeTruthy();
  expect(first()).toContain("Video 8");
  await user.selectOptions(screen.getByLabelText("Order"), "Biggest boom first");
  expect(first()).toContain("Video 1");
  refreshError = new ApiError(422, { message: "YouTube is down." });
  await user.click(screen.getByRole("button", { name: "Refresh" }));
  expect((await screen.findByRole("alert")).textContent).toBe("YouTube is down.");
  expect(screen.getByText("Video 8")).toBeTruthy(); // the list stays
});

it("keeps a deleted video in the list, without a checkbox, and removes it after asking", async () => {
  const user = userEvent.setup();
  likes = [{ id: "gone", url: "https://www.youtube.com/watch?v=gone", likedId: "l9", note: "great pacing", unavailable: true }];
  render(<Inspiration />);
  await user.click(await screen.findByRole("button", { name: /Videos I like/ }));
  expect(await screen.findByText(/no longer public on YouTube. Your note: great pacing/)).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Remove this video" }));
  await user.click(await screen.findByRole("button", { name: "Remove" }));
  expect(await screen.findByText(/Paste a video link above/)).toBeTruthy();
});

it("tells video links from channels, and keeps the longest notes inside the run's limit", () => {
  expect(["youtu.be/abc", "https://m.youtube.com/watch?v=abc&t=5", "youtube.com/shorts/abc"].every(isVideoLink)).toBe(true);
  expect(["youtube.com/@name", "youtube.com/@name/shorts", "@watch", "How to watch"].some(isVideoLink)).toBe(false);
  expect([times(6.24), times(0.04), times(1234.5)]).toEqual(["6.2", "0.04", "1,235"]);
  const picks = [1, 2, 3, 4, 5].map((n) => ({ ...video(n, 600), title: "T".repeat(100), boomScore: 1234.5 }));
  expect(runNotes(picks, picks.map((p) => ({ ...p, likedId: p.id, note: "n".repeat(200) }))).length).toBeLessThanOrEqual(2000);
  expect(runNotes([video(1, 600)])).toBe("");
});

it("tells references from names, and formats lengths", () => {
  expect(["@a", "https://www.youtube.com/@a", "UC" + "a".repeat(22)].every(isReference)).toBe(true);
  expect(["Marques Brownlee", "UCLA"].some(isReference)).toBe(false);
  expect([length(65), length(3723), length(undefined)]).toEqual(["1:05", "1:02:03", ""]);
});
