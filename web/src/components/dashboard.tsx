"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Plus } from "lucide-react";
import { MoreLink } from "@/components/nav-links";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { modelCalls, usd, type ModelStatusData } from "@/components/model-status";
import { Cost, StatusBadge } from "@/components/runs-list";
import { WorkspacesPanel } from "@/components/workspaces-panel";
import { approvalAbout, approvalTitle, hoursSince, usePendingApprovalList } from "@/lib/approvals";
import { age } from "@/lib/format";
import { healthLabel, isProblem, type Integration } from "@/lib/integrations";
import { runTitle, useRuns } from "@/lib/runs";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";


// What needs the owner now: the oldest decision leads, then the other decisions, problems, runs and workspaces.
// One filled button: Review while something waits, else New run.
export function Dashboard() {
  const approvals = usePendingApprovalList();
  const runs = useRuns();
  const integrations = useApi<Integration[]>("/integrations").data ?? [];
  const [tz] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const month = useApi<ModelStatusData>(`/models?tz=${encodeURIComponent(tz)}`).data?.month;
  const workspaces = useWorkspaces().data ?? [];
  const [now] = useState(Date.now);

  const waiting = approvals.data ?? [];
  const [lead, ...others] = waiting; // the API's order: oldest first
  const all = runs.data?.items ?? [];
  const running = all.filter((r) => r.status === "running" || r.status === "queued");
  // Running first, then the newest finished ones. Runs waiting for a decision are already above.
  const listed = [...running, ...all.filter((r) => !running.includes(r) && r.status !== "waiting_approval").slice(0, Math.max(0, 5 - running.length))];
  const warnings = integrations.filter((i) => isProblem(i.health));
  const wsTitle = (id: string) => workspaces.find((w) => w.id === id)?.title;
  const headline = !approvals.data ? "Home" : !lead ? "Nothing needs you right now" : waiting.length === 1 ? "1 decision is waiting for you" : `${waiting.length} decisions are waiting for you`;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="flex-1 text-title">{headline}</h1>
        <Button size="lg" variant={approvals.loading || lead ? "outline" : "default"} nativeButton={false} render={<Link href="/pipelines" />}><Plus /> New run</Button>
      </header>

      {approvals.loading ? <Loading what="approvals" className="h-36" /> : approvals.error ? <LoadError what="approvals" error={approvals.error} reload={approvals.reload} /> : lead && (
        <section aria-label="Decisions" className="flex flex-col gap-4">
          <Card className="ring-2 ring-primary"><CardContent className="flex flex-wrap items-end gap-4 px-6 py-2">
            <div className="flex min-w-60 flex-1 flex-col gap-2">
              <h2 className="text-headline">{approvalTitle(lead)}</h2>
              <p className="text-body">{approvalAbout(lead)}</p>
              <p className="text-body text-muted-foreground">{lead.workspaceTitle} · waiting {age(hoursSince(lead.createdAt, now))}</p>
            </div>
            <Button size="lg" className="px-6" nativeButton={false} render={<Link href={`/runs/${lead.runId}`} />}>Review</Button>
          </CardContent></Card>
          {others.length > 0 && (
            <ul>
              {others.slice(0, 4).map((a) => (
                <li key={a.id} className="border-t first:border-t-0">
                  <Link href={`/runs/${a.runId}`} className="flex flex-wrap items-baseline gap-x-4 rounded-lg px-2 py-4 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring">
                    <span className="font-semibold">{approvalTitle(a)}</span>
                    <span className="text-body">{approvalAbout(a)}</span>
                    <span className="text-body text-muted-foreground sm:ml-auto">{a.workspaceTitle} · waiting {age(hoursSince(a.createdAt, now))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {others.length > 4 && <MoreLink href="/approvals" className="self-start">All {waiting.length} approvals</MoreLink>}
        </section>
      )}

      {warnings.length > 0 && (
        <section aria-labelledby="d-warn" className="flex flex-wrap items-start gap-4 rounded-lg bg-destructive/10 px-4 py-4">
          <AlertTriangle className="mt-0.5 size-4 text-destructive" aria-hidden />
          <div className="flex-1 text-body">
            <h2 id="d-warn" className="font-semibold">Integrations need attention</h2>
            <ul className="text-muted-foreground">{warnings.map((w) => <li key={w.id}>{w.name}: {healthLabel[w.health]}</li>)}</ul>
          </div>
          <MoreLink href="/settings">Open Settings</MoreLink>
        </section>
      )}

      <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section aria-labelledby="d-runs" className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 id="d-runs" className="text-headline">Runs</h2>
          {all.length > 0 && <MoreLink href="/runs">View all</MoreLink>}
        </div>
        {runs.loading ? <Loading what="runs" /> : runs.error ? <LoadError what="runs" error={runs.error} reload={runs.reload} /> : !all.length ? (
          <p className="text-muted-foreground">No runs yet. Start your first one from a pipeline, or <Link href="/onboarding" className="underline underline-offset-4">finish setup</Link>.</p>
        ) : !listed.length ? <p className="text-muted-foreground">Every run is waiting for your decision.</p> : (
          <Card><CardContent>
            <ul>
              {listed.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
                  <Link href={`/runs/${r.id}`} className="tap inline-block font-semibold underline-offset-4 hover:underline">{runTitle(r)}</Link>
                  <StatusBadge s={r.status} />
                  <span className="ml-auto"><Cost spent={Number(r.spentUsd)} budget={Number(r.budgetUsd)} /></span>
                  <span className="w-full text-body text-muted-foreground">{[wsTitle(r.workspaceId), r.pipelineTitle ?? r.pipelineName, new Date(r.createdAt).toLocaleString()].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </CardContent></Card>
        )}
      </section>

      <WorkspacesPanel />
      </div>

      {/* The sidebar shows this from md up */}
      {month && <p className="text-body md:hidden text-muted-foreground">Spend this month: <span className="font-semibold text-foreground">{usd(month.costUsd)}</span> · {modelCalls(month.calls)}</p>}
    </div>
  );
}
