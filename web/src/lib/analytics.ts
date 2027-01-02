// The Creator Studio dashboard's numbers. SAMPLE DATA: nothing here comes from a channel, and the screen says so.
// Real figures need Google sign-in for the YouTube Analytics API (docs/integrations.md).

import type { Hue } from "@/lib/hues";

/** A number the Indian way: 12,345, then 4.86 lakh, then 1.84 crore. `scale` picks the unit, so a figure counting up to 4 lakh stays in lakh. */
export function indian(n: number, scale = n) {
  const [size, unit] = scale >= 1e7 ? [1e7, " crore"] : scale >= 1e5 ? [1e5, " lakh"] : [1, ""];
  return (n / size).toLocaleString("en-IN", unit ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }) + unit;
}
export const indianFull = (n: number) => Math.round(n).toLocaleString("en-IN");

/** Round gridline values from 0 to at or above the highest point. */
export function ticks(max: number) {
  const rough = max / 4;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * ten).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

// Repeatable noise from -1 to 1. Math.random would give the server and the browser different pages.
const noise = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };

/** Views per day for the last 28 days, oldest first. */
export const dailyViews = Array.from({ length: 28 }, (_, i) =>
  Math.round(480_000 + i * 9_000 + 70_000 * Math.sin((i / 7) * 2 * Math.PI) + 45_000 * noise(i + 1)));

const totalViews = dailyViews.reduce((a, b) => a + b, 0);
export const kpis: { label: string; value: number; prefix: string; unit: string; change: number; glow: Hue }[] = [
  { label: "Subscribers", value: 1_284_560, prefix: "", unit: "", change: 3.2, glow: "blue" },
  { label: "Views", value: totalViews, prefix: "", unit: "", change: 18.6, glow: "red" },
  { label: "Watch time", value: 942_310, prefix: "", unit: "hours", change: 12.4, glow: "yellow" },
  { label: "Revenue", value: 1_473_280, prefix: "₹", unit: "", change: 21.9, glow: "aqua" },
];

export const topVideos: { title: string; length: string; views: number; tile: Hue }[] = [
  { title: "I built a home server for ₹15,000", length: "14:32", views: 4_218_400, tile: "red" },
  { title: "5 AI tools I use every day", length: "9:48", views: 3_106_900, tile: "blue" },
  { title: "My full desk setup, explained", length: "18:05", views: 2_247_300, tile: "yellow" },
  { title: "Editing a video in 30 minutes", length: "11:20", views: 1_385_700, tile: "aqua" },
  { title: "What nobody tells you about NAS", length: "16:41", views: 864_200, tile: "red" },
];

/** Views per hour for the last 48 hours, oldest first. The last one is the hour still running. */
export const firstHours = Array.from({ length: 48 }, (_, i) =>
  i === 47 ? 6_200 : Math.round(27_000 + 11_000 * Math.sin(((i - 9) / 24) * 2 * Math.PI) + 3_500 * noise(i + 50)));

export const TICKS_PER_BAR = 15;
/** One live update: views land in the current bar, and after TICKS_PER_BAR updates a new bar starts and the oldest drops off. */
export function tick(hours: number[], n: number) {
  const added = Math.round(1_500 + 700 * noise(n + 200));
  return n % TICKS_PER_BAR === 0 ? [...hours.slice(1), added] : [...hours.slice(0, -1), hours[hours.length - 1] + added];
}
