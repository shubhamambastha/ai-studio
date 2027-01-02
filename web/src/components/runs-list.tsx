"use client";

import Link from "next/link";
import { useState } from "react";
import { Workflow } from "lucide-react";
import { Empty, Meter, Pulse, WorkspaceTile } from "@/components/accents";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { usd } from "@/components/model-status";
import { cn } from "@/lib/utils";
import { runTone } from "@/lib/format";
import { runStatuses, runTitle, statusLabel, useRuns, type RunSummary, type StepStatus } from "@/lib/runs";
import { useWorkspaces, type WorkspaceSummary } from "@/lib/workspaces";

const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";

export const StatusBadge = ({ s }: { s: StepStatus }) => <Badge className={runTone[s]}>{s === "running" && <Pulse hue="blue" />}{statusLabel[s]}</Badge>;

// Cost chip: takes the accent at 80 percent of the budget
export function Cost({ spent, budget }: { spent: number; budget: number }) {
  const warn = budget > 0 && spent / budget >= 0.8;
  return (
    <span className={cn("inline-flex h-5 items-center rounded-full px-2 text-caption", warn ? "bg-accent-soft text-accent-soft-foreground" : "bg-muted text-muted-foreground")}>
      {usd(spent)} / {usd(budget)}{warn && " · near budget"}
    </span>
  );
}

/** What a run is about, its status and spend, and where it came from. `named` adds the workspace's name. */
export function RunLine({ r, workspace, named = true, title }: { r: RunSummary; workspace?: WorkspaceSummary; named?: boolean; title: React.ReactNode }) {
  const [spent, budget] = [Number(r.spentUsd), Number(r.budgetUsd)];
  const share = budget > 0 ? spent / budget : 0;
  return (
    <div className="flex items-start gap-4">
      <WorkspaceTile kind={workspace?.kind} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">{title}<StatusBadge s={r.status} /><span className="ml-auto"><Cost spent={spent} budget={budget} /></span></div>
        <Meter share={share} hue={share >= 0.8 ? "yellow" : "blue"} />
        <div className="text-body text-muted-foreground">{[named && workspace?.title, r.pipelineTitle ?? r.pipelineName, new Date(r.createdAt).toLocaleString()].filter(Boolean).join(" · ")}</div>
      </div>
    </div>
  );
}

/** One run as a link to its page. */
export function RunCard({ r, workspace }: { r: RunSummary; workspace?: WorkspaceSummary }) {
  return (
    <Link href={`/runs/${r.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
      <Card className="transition-colors hover:bg-muted/50">
        <CardContent><RunLine r={r} workspace={workspace} title={<span className="font-semibold">{runTitle(r)}</span>} /></CardContent>
      </Card>
    </Link>
  );
}

// GET /runs, newest first. The filters go to the API as query parameters.
export function RunsList() {
  const [ws, setWs] = useState("");
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useRuns(`${ws ? `&workspaceId=${ws}` : ""}${status ? `&status=${status}` : ""}`);
  const workspaces = useWorkspaces().data ?? [];
  const filtered = !!(ws || status);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Workspace" className={selectCls} value={ws} onChange={(e) => setWs(e.target.value)}>
          <option value="">Workspace: all</option>
          {workspaces.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
        <select aria-label="Status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Status: all</option>
          {runStatuses.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
        </select>
      </div>

      {loading ? <Loading what="runs" /> : error ? <LoadError what="runs" error={error} reload={reload} /> : !data?.items.length ? (
        filtered ? <p className="text-muted-foreground">No runs match these filters.</p> : (
          <Empty icon={Workflow} hue="yellow"><p>No runs yet. Start one from <Link href="/pipelines" className="underline">Pipelines</Link>.</p>
          </Empty>
        )
      ) : (
        <ul className="flex flex-col gap-4">
          {data.items.map((r) => <li key={r.id}><RunCard r={r} workspace={workspaces.find((w) => w.id === r.workspaceId)} /></li>)}
          {data.nextCursor && <li className="text-body text-muted-foreground">Showing the newest {data.items.length} runs.</li>}
        </ul>
      )}
    </div>
  );
}
