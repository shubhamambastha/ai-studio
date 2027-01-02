"use client";

import { useState, type ReactNode } from "react";
import { StatCard } from "@/components/accents";
import type { RunSummary } from "@/lib/runs";

const WEEK = 7 * 24 * 3_600_000;

/** Running, finished and failed runs as key figures, with room for one more. Dashes until the runs have loaded. */
export function RunStats({ runs, children }: { runs?: RunSummary[]; children: ReactNode }) {
  const [now] = useState(Date.now);
  // By start time: the API's list doesn't say when a run ended.
  const week = (status: RunSummary["status"]) => runs?.filter((r) => r.status === status && now - Date.parse(r.createdAt) < WEEK).length ?? "–";
  const running = runs?.filter((r) => r.status === "running").length;
  const queued = runs?.filter((r) => r.status === "queued").length;
  return (
    <section aria-label="Key figures" className="grid grid-cols-2 gap-4 md:gap-6 xl:grid-cols-4">
      <StatCard label="Running" hue="blue" live={!!running} hint={queued ? `${queued} queued` : "right now"}>{running ?? "–"}</StatCard>
      <StatCard label="Finished" hue="aqua" hint="started in the last 7 days">{week("done")}</StatCard>
      <StatCard label="Failed" hue="red" hint="started in the last 7 days">{week("failed")}</StatCard>
      {children}
    </section>
  );
}
