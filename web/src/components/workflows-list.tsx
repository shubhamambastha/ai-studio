"use client";

import Link from "next/link";
import { useState } from "react";
import { Workflow } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { runTone as tone } from "@/lib/format";
import { historyRunIds } from "@/lib/mock-executions";
import { detailRunIds, runStatuses, type RunRow } from "@/lib/mock-runs";

const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";

// Cost chip: turns amber at 80 percent of the budget
export function Cost({ spent, budget }: { spent: number; budget: number }) {
  const warn = spent / budget >= 0.8;
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-xs", warn ? "bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200" : "bg-muted text-muted-foreground")}>
      ${spent.toFixed(2)} / ${budget.toFixed(2)}{warn && " · near budget"}
    </span>
  );
}

export function WorkflowsList({ items }: { items: RunRow[] }) {
  const [ws, setWs] = useState("");
  const [status, setStatus] = useState("");
  const shown = items.filter((r) => (!ws || r.workspace === ws) && (!status || r.status === status));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Workspace" className={selectCls} value={ws} onChange={(e) => setWs(e.target.value)}>
          <option value="">Workspace: all</option>
          {[...new Set(items.map((r) => r.workspace))].map((w) => <option key={w}>{w}</option>)}
        </select>
        <select aria-label="Status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Status: all</option>
          {runStatuses.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      {!items.length ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
          <Workflow className="size-8" /><p>No runs yet. Start one from Pipelines.</p>
        </CardContent></Card>
      ) : !shown.length ? (
        <p className="text-muted-foreground">No runs match these filters.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((r) => {
            const body = (
              <Card className={cn(detailRunIds.includes(r.id) && "transition-colors hover:bg-muted/50")}>
                <CardContent className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    <Badge className={tone[r.status]}>{r.status}</Badge>
                    <span className="ml-auto"><Cost spent={r.spent} budget={r.budget} /></span>
                  </div>
                  <div className="text-sm text-muted-foreground">{r.workspace} · {r.pipeline} · {r.started}</div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <div className="h-1.5 w-28 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(r.stepsDone / r.stepsTotal) * 100}%` }} /></div>
                    {r.stepsDone} of {r.stepsTotal} steps
                    {!detailRunIds.includes(r.id) && historyRunIds.includes(r.id) && <Link href={`/runs/${r.id}/history`} className="ml-auto font-medium underline underline-offset-4">Execution history</Link>}
                  </div>
                </CardContent>
              </Card>
            );
            // mock: only run-1 has a detail page until the API client exists
            return <li key={r.id}>{detailRunIds.includes(r.id) ? <Link href={`/runs/${r.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">{body}</Link> : body}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
