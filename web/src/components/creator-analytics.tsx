"use client";

import { useEffect, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Play, Triangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dailyViews, firstHours, indian, indianFull, kpis, tick, ticks, topVideos } from "@/lib/analytics";
import { cn } from "@/lib/utils";

/** Goes from 0 to 1 once, after the screen opens. Straight to 1 when the system asks for reduced motion. */
function useProgress(ms: number) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let start: number | undefined;
    let frame = requestAnimationFrame(function step(now) {
      start ??= now;
      const t = still ? 1 : Math.min(1, (now - start) / ms);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [ms]);
  return progress;
}

const Pulse = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("relative flex size-2", className)}>
    <span className="absolute inset-0 rounded-full bg-chart-red motion-safe:animate-ping" />
    <span className="relative size-2 rounded-full bg-chart-red" />
  </span>
);

function Kpi({ label, value, prefix, unit, change, glow }: (typeof kpis)[number]) {
  const progress = useProgress(1600);
  return (
    <Card className="relative">
      <span aria-hidden className={cn("absolute -right-8 -top-8 size-32 rounded-full opacity-30 blur-3xl", glow)} />
      <CardContent className="relative flex flex-col gap-2">
        <h2 className="text-body text-muted-foreground">{label}</h2>
        {/* Screen readers get the final figure, not every step of the count */}
        <p className="text-title tabular-nums" aria-hidden>
          {prefix}{indian(value * progress, value)}{unit && <span className="text-body font-normal text-muted-foreground"> {unit}</span>}
        </p>
        <p className="sr-only">{prefix}{indianFull(value)} {unit}</p>
        <p className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
          <Badge className="bg-success-soft text-success"><Triangle aria-hidden className="size-4 scale-50 fill-current" /><span className="sr-only">Up </span>{change}%</Badge>
          vs previous 28 days
        </p>
      </CardContent>
    </Card>
  );
}

// The line, in a 100 by 100 box stretched over the plot. Each day is a third of the way between its control points,
// so x moves evenly along a segment and the dot can find its height from the same four numbers.
const grid = ticks(Math.max(...dailyViews));
const top = grid[grid.length - 1];
const last = dailyViews.length - 1;
const ys = dailyViews.map((v) => 100 - (v / top) * 100);
const slope = (i: number) => (ys[Math.min(last, i + 1)] - ys[Math.max(0, i - 1)]) / 2;
const segment = (i: number) => [ys[i], ys[i] + slope(i) / 3, ys[i + 1] - slope(i + 1) / 3, ys[i + 1]];
const x = (i: number) => (i / last) * 100;
const line = `M0 ${ys[0]}` + ys.slice(1).map((_, i) => { const [, a, b, c] = segment(i); return `C${x(i + 1 / 3)} ${a} ${x(i + 2 / 3)} ${b} ${x(i + 1)} ${c}`; }).join("");
function heightAt(progress: number) {
  const i = Math.min(last - 1, Math.floor(progress * last));
  const t = progress * last - i;
  const [a, b, c, d] = segment(i);
  return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;
}
const dayLabel = (i: number) => (i === last ? "Yesterday" : `${last - i + 1} days ago`);

function ViewsChart() {
  const progress = useProgress(2600);
  const [day, setDay] = useState<number | null>(null);
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setDay(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last))));
  };
  const keys = (e: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setDay((d) => Math.max(0, Math.min(last, (d ?? last) + move)));
  };
  return (
    <Card className="lg:col-span-2">
      <CardHeader><CardTitle><h2>Views</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex min-h-72 flex-1 gap-2">
          <div aria-hidden className="relative w-16 shrink-0 text-right text-caption tabular-nums text-muted-foreground">
            {grid.map((v) => <span key={v} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${100 - (v / top) * 100}%` }}>{v ? `${v / 1e5} lakh` : 0}</span>)}
          </div>
          <div role="slider" tabIndex={0} aria-label="Views per day. Use the left and right arrow keys to read each day."
            aria-valuemin={0} aria-valuemax={last} aria-valuenow={day ?? last} aria-valuetext={`${dayLabel(day ?? last)}: ${indianFull(dailyViews[day ?? last])} views`}
            className="relative mr-2 min-w-0 flex-1 touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            onPointerMove={point} onPointerDown={point} onPointerLeave={() => setDay(null)} onKeyDown={keys} onFocus={() => setDay((d) => d ?? last)} onBlur={() => setDay(null)}>
            {grid.map((v) => <div key={v} className={cn("absolute inset-x-0 border-t", v && "border-dashed")} style={{ top: `${100 - (v / top) * 100}%` }} />)}
            {/* Uncovered from the left as it draws. The negative insets leave room for the glow. */}
            <div className="absolute inset-0" style={{ clipPath: `inset(-24px ${progress < 1 ? `${100 - progress * 100}%` : "-24px"} -24px -24px)` }}>
              <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full fill-chart-red opacity-15"><path d={`${line}V100H0Z`} /></svg>
              <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="chart-glow absolute inset-0 size-full overflow-visible fill-none stroke-chart-red">
                <path d={line} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
            <span aria-hidden className="chart-glow absolute grid size-4 -translate-1/2 place-items-center rounded-full bg-card" style={{ left: `${progress * 100}%`, top: `${heightAt(progress)}%` }}>
              <Pulse className="size-2" />
            </span>
            {day !== null && (
              <div aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-input" style={{ left: `${x(day)}%` }}>
                <span className="absolute left-0 size-2 -translate-1/2 rounded-full bg-chart-red ring-2 ring-card" style={{ top: `${ys[day]}%` }} />
                <div className={cn("absolute top-0 flex flex-col whitespace-nowrap rounded-md border bg-popover p-2 text-caption", day > last / 2 ? "right-2" : "left-2")}>
                  <b className="text-body">{indianFull(dailyViews[day])}</b>
                  <span className="text-muted-foreground">{dayLabel(day)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
        <div aria-hidden className="flex gap-2 text-caption text-muted-foreground"><span className="w-16 shrink-0" /><span className="mr-2 flex flex-1 justify-between"><span>28 days ago</span><span>2 weeks ago</span><span>Yesterday</span></span></div>
        <details>
          <summary className="tap w-fit cursor-pointer text-body text-muted-foreground">Show as a table</summary>
          <div className="mt-4 max-h-72 overflow-auto">
            <table className="w-full text-left tabular-nums">
              <thead><tr className="border-b"><th scope="col" className="py-2 font-semibold">Day</th><th scope="col" className="py-2 text-right font-semibold">Views</th></tr></thead>
              <tbody>{dailyViews.map((v, i) => <tr key={i} className="border-b last:border-0"><td className="py-2">{dayLabel(i)}</td><td className="py-2 text-right">{indianFull(v)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

function Realtime() {
  const [{ hours }, setLive] = useState({ hours: firstHours, n: 0 });
  const [hovered, setHovered] = useState<number | null>(null);
  useEffect(() => {
    const t = setInterval(() => setLive((s) => ({ hours: tick(s.hours, s.n + 1), n: s.n + 1 })), 2000);
    return () => clearInterval(t);
  }, []);
  const max = Math.max(...hours);
  return (
    <Card>
      <CardHeader><CardTitle><h2 className="flex items-center gap-2">Realtime <Pulse /></h2></CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <p className="text-title tabular-nums">{indianFull(hours.reduce((a, b) => a + b, 0))}</p>
          <p className="text-caption text-muted-foreground">
            {hovered === null ? "Views in the last 48 hours" : `${indianFull(hours[hovered])} views, ${hovered === 47 ? "this hour" : `${47 - hovered} h ago`}`}
          </p>
        </div>
        <div>
          <div role="img" aria-label="Views per hour for the last 48 hours" className="flex h-24 border-b" onPointerLeave={() => setHovered(null)}>
            {hours.map((v, i) => (
              <div key={i} className="group flex min-w-0 flex-1 items-end pr-px" onPointerEnter={() => setHovered(i)}>
                <div className={cn("w-full rounded-t-sm bg-chart-red transition-[height] duration-500 group-hover:opacity-100 motion-reduce:transition-none", i < 47 && "opacity-60")} style={{ height: `${(v / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <div aria-hidden className="mt-2 flex justify-between text-caption text-muted-foreground"><span>48 h ago</span><span>Now</span></div>
        </div>
      </CardContent>
    </Card>
  );
}

function TopVideos() {
  const progress = useProgress(1600);
  return (
    <Card>
      <CardHeader><CardTitle><h2>Top videos</h2></CardTitle></CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4">
          {topVideos.map((v) => (
            <li key={v.title} className="flex items-center gap-4">
              <span className="relative grid h-12 w-20 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
                <span aria-hidden className={cn("absolute inset-0 opacity-30", v.tile)} />
                <Play aria-hidden className="relative size-5 fill-current" />
                <span className="absolute bottom-0 right-0 rounded-tl-sm bg-card px-1 min-w-4 text-caption tabular-nums">{v.length}</span>
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex gap-2"><span className="min-w-0 flex-1 truncate" title={v.title}>{v.title}</span><span className="shrink-0 tabular-nums text-muted-foreground">{indian(v.views)}</span></div>
                <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-chart-red" style={{ width: `${(v.views / topVideos[0].views) * 100 * progress}%` }} /></div>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** The channel's last 28 days. Every number is sample data until the channel is connected (lib/analytics.ts). */
export function CreatorAnalytics({ tabs }: { tabs: ReactNode }) {
  return (
    <>
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title">Creator Studio · Last 28 days</h1>
          <Badge variant="outline"><Pulse /> LIVE</Badge>
          <Badge variant="secondary">Sample data</Badge>
        </div>
        <p className="text-muted-foreground">These numbers are made up to show the layout. Your channel isn&apos;t connected yet.</p>
      </header>
      {tabs}
      <div className="flex flex-col gap-6">
        <section aria-label="Key figures" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">{kpis.map((k) => <Kpi key={k.label} {...k} />)}</section>
        <div className="grid gap-6 lg:grid-cols-3">
          <ViewsChart />
          <div className="flex min-w-0 flex-col gap-6"><Realtime /><TopVideos /></div>
        </div>
      </div>
    </>
  );
}
