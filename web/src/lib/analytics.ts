// The Creator Studio dashboard's numbers: the owner's channel from GET /youtube/analytics (api/src/youtube/analytics.ts), or
// SAMPLE DATA until the channel is connected in Settings. The screen says which one it shows.

import type { Hue } from "@/lib/hues";

/** A number the Indian way: 12,345, then 4.86 lakh, then 1.84 crore. `scale` picks the unit, so a figure counting up to 4 lakh stays in lakh. */
export function indian(n: number, scale = n) {
  const [size, unit] = scale >= 1e7 ? [1e7, " crore"] : scale >= 1e5 ? [1e5, " lakh"] : [1, ""];
  return (n / size).toLocaleString("en-IN", unit ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }) + unit;
}
export const indianFull = (n: number) => Math.round(n).toLocaleString("en-IN");

/** A gridline's label, in the unit of the top one. */
export function axisLabel(v: number, top: number) {
  const [size, unit] = top >= 1e7 ? [1e7, " crore"] : top >= 1e5 ? [1e5, " lakh"] : [1, ""];
  return v ? `${unit ? +(v / size).toFixed(2) : indianFull(v)}${unit}` : "0";
}

/** Round gridline values from 0 to at or above the highest point. Whole numbers, and never a flat axis when there are no views. */
export function ticks(max: number) {
  max = Math.max(max, 4);
  const rough = max / 4;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * ten).find((s) => s >= rough && Number.isInteger(s))!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

// Repeatable noise from -1 to 1. Math.random would give the server and the browser different pages.
const noise = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };

export interface Kpi { label: string; value: number | null; prefix: string; unit: string; change: number | null; glow: Hue; note?: string }
export interface TopVideo { id: string; title: string; length: string; views: number; tile: Hue; note?: string }
/** What the screen draws, sample or real. `days` are oldest first. */
export interface Dashboard { kpis: Kpi[]; days: { label: string; views: number }[]; topVideos: TopVideo[]; latest?: TopVideo[] }

type Figure = { value: number; change: number | null };
/** GET /youtube/analytics */
export type AnalyticsAnswer = { connected: false } | {
  connected: true; channel: string; days: { day: string; views: number }[];
  subscribers: Figure | null; views: Figure; watchHours: Figure; revenue: Figure | null;
  topVideos: { id: string; title: string; durationSeconds?: number; views: number }[];
  latest: { id: string; title: string; durationSeconds?: number; publishedAt: string; views: number }[];
};

const two = (n: number) => String(n).padStart(2, "0");
const clock = (s?: number) => s === undefined ? "" : s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
const dayName = (day: string) => new Date(day).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const TILES: Hue[] = ["red", "blue", "yellow", "aqua", "red"];

export function realDashboard(a: Extract<AnalyticsAnswer, { connected: true }>): Dashboard {
  const none = { value: null, change: null };
  const video = (v: { id: string; title: string; durationSeconds?: number; views: number }, i: number): TopVideo => ({ id: v.id, title: v.title, length: clock(v.durationSeconds), views: v.views, tile: TILES[i % TILES.length] });
  return {
    kpis: [
      { label: "Subscribers", prefix: "", unit: "", glow: "blue", ...(a.subscribers ?? { ...none, note: "Hidden on your channel" }) },
      { label: "Views", prefix: "", unit: "", glow: "red", ...a.views },
      // Whole hours hide a small channel's watch time, so under ten hours it is in minutes.
      { label: "Watch time", prefix: "", glow: "yellow", change: a.watchHours.change, ...(a.watchHours.value < 10 ? { value: a.watchHours.value * 60, unit: "minutes" } : { value: a.watchHours.value, unit: "hours" }) },
      { label: "Revenue", prefix: "₹", unit: "", glow: "aqua", ...(a.revenue ?? { ...none, note: "Needs a monetised channel and the revenue permission" }) },
    ],
    days: a.days.map((d) => ({ label: dayName(d.day), views: d.views })),
    topVideos: a.topVideos.map(video),
    latest: a.latest.map((v, i) => ({ ...video(v, i), note: new Date(v.publishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) })),
  };
}

// ---- sample data ----

/** Views per day for the last 28 days, oldest first. */
const dailyViews = Array.from({ length: 28 }, (_, i) =>
  Math.round(480_000 + i * 9_000 + 70_000 * Math.sin((i / 7) * 2 * Math.PI) + 45_000 * noise(i + 1)));

const totalViews = dailyViews.reduce((a, b) => a + b, 0);
const kpis: Kpi[] = [
  { label: "Subscribers", value: 1_284_560, prefix: "", unit: "", change: 3.2, glow: "blue" },
  { label: "Views", value: totalViews, prefix: "", unit: "", change: 18.6, glow: "red" },
  { label: "Watch time", value: 942_310, prefix: "", unit: "hours", change: 12.4, glow: "yellow" },
  { label: "Revenue", value: 1_473_280, prefix: "₹", unit: "", change: 21.9, glow: "aqua" },
];

const topVideos: TopVideo[] = [
  { id: "sample-1", title: "I built a home server for ₹15,000", length: "14:32", views: 4_218_400, tile: "red" },
  { id: "sample-2", title: "5 AI tools I use every day", length: "9:48", views: 3_106_900, tile: "blue" },
  { id: "sample-3", title: "My full desk setup, explained", length: "18:05", views: 2_247_300, tile: "yellow" },
  { id: "sample-4", title: "Editing a video in 30 minutes", length: "11:20", views: 1_385_700, tile: "aqua" },
  { id: "sample-5", title: "What nobody tells you about NAS", length: "16:41", views: 864_200, tile: "red" },
];

export const sample: Dashboard = {
  kpis, topVideos,
  days: dailyViews.map((views, i) => ({ views, label: i === 27 ? "Yesterday" : `${28 - i} days ago` })),
};

/** Views per hour for the last 48 hours, oldest first. The last one is the hour still running. */
export const firstHours = Array.from({ length: 48 }, (_, i) =>
  i === 47 ? 6_200 : Math.round(27_000 + 11_000 * Math.sin(((i - 9) / 24) * 2 * Math.PI) + 3_500 * noise(i + 50)));

export const TICKS_PER_BAR = 15;
/** One live update: views land in the current bar, and after TICKS_PER_BAR updates a new bar starts and the oldest drops off. */
export function tick(hours: number[], n: number) {
  const added = Math.round(1_500 + 700 * noise(n + 200));
  return n % TICKS_PER_BAR === 0 ? [...hours.slice(1), added] : [...hours.slice(0, -1), hours[hours.length - 1] + added];
}
