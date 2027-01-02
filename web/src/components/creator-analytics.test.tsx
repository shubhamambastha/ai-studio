import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CreatorAnalytics } from "@/components/creator-analytics";
import { ApiError } from "@/lib/api";
import { axisLabel, firstHours, indian, indianFull, sample, realDashboard, tick, ticks, TICKS_PER_BAR, type AnalyticsAnswer } from "@/lib/analytics";

let answer: AnalyticsAnswer | ApiError;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async () => { if (answer instanceof Error) throw answer; return answer; }),
}));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("writes numbers in lakh and crore, keeping the unit of the figure being counted to", () => {
  expect([99_999, 486_000, 18_400_000].map((n) => indian(n))).toEqual(["99,999", "4.86 lakh", "1.84 crore"]);
  expect(indian(0, 486_000)).toBe("0.00 lakh");
  expect(indianFull(12_345_678)).toBe("1,23,45,678");
});

it("covers the data with round gridlines", () => {
  expect(ticks(730_000)).toEqual([0, 200_000, 400_000, 600_000, 800_000]);
  expect(ticks(800_000).at(-1)).toBe(800_000);
  expect(ticks(0)).toEqual([0, 1, 2, 3, 4]); // a new channel
  expect(ticks(9)).toEqual([0, 5, 10]);
  expect([axisLabel(0, 800_000), axisLabel(250_000, 800_000), axisLabel(1_500, 2_000)]).toEqual(["0", "2.5 lakh", "1,500"]);
});

it("adds live views to the current hour, then starts a new one", () => {
  const same = tick(firstHours, 1);
  expect(same.slice(0, 47)).toEqual(firstHours.slice(0, 47));
  expect(same[47]).toBeGreaterThan(firstHours[47]);
  const next = tick(firstHours, TICKS_PER_BAR);
  expect(next).toHaveLength(48);
  expect(next.slice(0, 47)).toEqual(firstHours.slice(1));
});

it("says the data is a sample, shows final figures with reduced motion, keeps ticking, and reads days by keyboard", async () => {
  answer = { connected: false };
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.useFakeTimers();
  render(<CreatorAnalytics tabs={null} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(50); });
  act(() => { vi.advanceTimersByTime(50); }); // the figures appear after the answer, then count up
  expect(screen.getByText("Sample data")).toBeTruthy();
  for (const k of sample.kpis) expect(screen.getAllByText((_, el) => el?.tagName === "P" && !!el.textContent?.startsWith(k.prefix + indian(k.value!))).length).toBeGreaterThan(0);

  const total = () => screen.getByText("Views in the last 48 hours").previousSibling!.textContent;
  const before = total();
  act(() => { vi.advanceTimersByTime(2000); });
  expect(total()).not.toBe(before);

  const chart = screen.getByRole("slider");
  fireEvent.keyDown(chart, { key: "ArrowLeft" });
  expect(chart.getAttribute("aria-valuetext")).toBe(`2 days ago: ${indianFull(sample.days[26].views)} views`);
});

const real: AnalyticsAnswer = {
  connected: true, channel: "My channel",
  days: Array.from({ length: 28 }, (_, i) => ({ day: new Date(Date.UTC(2026, 11, 3 + i)).toISOString().slice(0, 10), views: i * 10 })),
  subscribers: { value: 1_230, change: 2.5 }, views: { value: 3_780, change: -12 }, watchHours: { value: 41.5, change: null }, revenue: null,
  topVideos: [{ id: "aaa", title: "My video", durationSeconds: 3_725, views: 900 }],
  latest: [{ id: "new", title: "Uploaded after the figures end", durationSeconds: 40, publishedAt: "2026-12-31T12:00:00Z", views: 291 }],
};

it("shows the channel's own figures once connected, with nothing from the sample", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  answer = real;
  render(<CreatorAnalytics tabs={null} />);
  expect(await screen.findByText(/My channel, 3 Dec to 30 Dec/)).toBeTruthy();
  expect(screen.queryByText("Sample data")).toBeNull();
  expect(screen.queryByText("Realtime")).toBeNull();
  expect(screen.getByText("Not available")).toBeTruthy();
  expect(screen.getByText("Down")).toBeTruthy();
  expect(screen.getByText("My video")).toBeTruthy();
  expect(screen.getByText("Uploaded after the figures end").closest("li")!.textContent).toMatch(/291.*31 Dec/);
  expect(screen.getByText("1:02:05")).toBeTruthy();
  expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toBe("30 Dec: 270 views");
});

it("gives a small channel's watch time in minutes", () => {
  const watch = (value: number) => realDashboard({ ...(real as Extract<AnalyticsAnswer, { connected: true }>), watchHours: { value, change: -83 } }).kpis[2];
  expect(watch(0.5)).toMatchObject({ value: 30, unit: "minutes", change: -83 });
  expect(watch(41.5)).toMatchObject({ value: 41.5, unit: "hours" });
});

it("shows why the figures can't load, never the sample in their place", async () => {
  answer = new ApiError(422, { code: "YOUTUBE_NEEDS_REAUTH", message: "The sign-in expired or was revoked." });
  render(<CreatorAnalytics tabs={null} />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/expired or was revoked/);
  expect(screen.getByText("Open Settings").closest("a")!.getAttribute("href")).toBe("/settings");
  expect(screen.queryByText("Views")).toBeNull();
});
