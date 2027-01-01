import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CreatorAnalytics } from "@/components/creator-analytics";
import { dailyViews, firstHours, indian, indianFull, kpis, tick, ticks, TICKS_PER_BAR } from "@/lib/analytics";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("writes numbers in lakh and crore, keeping the unit of the figure being counted to", () => {
  expect([99_999, 486_000, 18_400_000].map((n) => indian(n))).toEqual(["99,999", "4.86 lakh", "1.84 crore"]);
  expect(indian(0, 486_000)).toBe("0.00 lakh");
  expect(indianFull(12_345_678)).toBe("1,23,45,678");
});

it("covers the data with round gridlines", () => {
  expect(ticks(730_000)).toEqual([0, 200_000, 400_000, 600_000, 800_000]);
  expect(ticks(800_000).at(-1)).toBe(800_000);
});

it("adds live views to the current hour, then starts a new one", () => {
  const same = tick(firstHours, 1);
  expect(same.slice(0, 47)).toEqual(firstHours.slice(0, 47));
  expect(same[47]).toBeGreaterThan(firstHours[47]);
  const next = tick(firstHours, TICKS_PER_BAR);
  expect(next).toHaveLength(48);
  expect(next.slice(0, 47)).toEqual(firstHours.slice(1));
});

it("says the data is a sample, shows final figures with reduced motion, keeps ticking, and reads days by keyboard", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.useFakeTimers();
  render(<CreatorAnalytics tabs={null} />);
  act(() => { vi.advanceTimersByTime(50); });
  expect(screen.getByText("Sample data")).toBeTruthy();
  for (const k of kpis) expect(screen.getAllByText((_, el) => el?.tagName === "P" && !!el.textContent?.startsWith(k.prefix + indian(k.value))).length).toBeGreaterThan(0);

  const total = () => screen.getByText("Views in the last 48 hours").previousSibling!.textContent;
  const before = total();
  act(() => { vi.advanceTimersByTime(2000); });
  expect(total()).not.toBe(before);

  const chart = screen.getByRole("slider");
  fireEvent.keyDown(chart, { key: "ArrowLeft" });
  expect(chart.getAttribute("aria-valuetext")).toBe(`2 days ago: ${indianFull(dailyViews[26])} views`);
});
