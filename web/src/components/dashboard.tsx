"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { modelCalls, usd, type ModelStatusData } from "@/components/model-status";
import { Cost, StatusBadge } from "@/components/workflows-list";
import { WorkspacesPanel } from "@/components/workspaces-panel";
import { approvalAbout, approvalTitle, hoursSince, usePendingApprovalList } from "@/lib/approvals";
import { age } from "@/lib/format";
import { healthLabel, isProblem, type Integration } from "@/lib/integrations";
import { runTitle, useRuns } from "@/lib/runs";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";

const more = "text-sm font-medium underline-offset-4 hover:underline";

// The studio at a glance: decisions first, then problems, workspaces, totals and runs. Everything comes from the API.
export function Dashboard() {
  const approvals = usePendingApprovalList();
  const runs = useRuns();
  const integrations = useApi<Integration[]>("/integrations").data ?? [];
  const [tz] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const month = useApi<ModelStatusData>(`/models?tz=${encodeURIComponent(tz)}`).data?.month;
  const workspaces = useWorkspaces().data ?? [];
  const [now] = useState(Date.now);

  const waiting = approvals.data ?? [];
  const all = runs.data?.items ?? [];
  const running = all.filter((r) => r.status === "running" || r.status === "queued");
  const failed = all.filter((r) => r.status === "failed");
  const warnings = integrations.filter((i) => isProblem(i.health));
  const wsTitle = (id: string) => workspaces.find((w) => w.id === id)?.title;
  const count = (n: number, ready: boolean) => (ready ? String(n) : "–");

  const stats = [
    { label: "Needs your decision", value: count(waiting.length, !!approvals.data) },
    { label: "Running now", value: count(running.length, !!runs.data) },
    { label: "Failed runs", value: count(failed.length, !!runs.data) },
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-3xl font-semibold">Welcome back</h1>
          <p className="text-muted-foreground">Your studio at a glance</p>
        </div>
        <Button size="lg" nativeButton={false} render={<Link href="/pipelines" />}><Plus /> New workflow</Button>
      </header>

      {/* Decisions come first, on phone and desktop */}
      <section aria-labelledby="d-decisions" className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h2 id="d-decisions" className="text-xl font-semibold">Needs your decision</h2>
          {waiting.length > 0 && <Badge className="bg-accent text-accent-foreground">{waiting.length}</Badge>}
          <Link href="/approvals" className={`ml-auto ${more}`}>Open approvals →</Link>
        </div>
        {approvals.loading ? <Loading what="approvals" className="h-24" /> : approvals.error ? <LoadError what="approvals" error={approvals.error} reload={approvals.reload} /> : waiting.length ? (
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {waiting.map((a) => (
              <li key={a.id}>
                <Card className="h-full border-accent bg-accent/40"><CardContent className="flex h-full flex-col gap-2">
                  <div className="font-medium">{approvalTitle(a)}</div>
                  <div className="text-sm text-muted-foreground">{a.workspaceTitle} · {approvalAbout(a)}</div>
                  <div className="text-sm text-muted-foreground">Waiting {age(hoursSince(a.createdAt, now))}</div>
                  <Button className="mt-auto self-start" nativeButton={false} render={<Link href={`/runs/${a.runId}`} />}>Review</Button>
                </CardContent></Card>
              </li>
            ))}
          </ul>
        ) : (
          <Card><CardContent className="py-8 text-center text-muted-foreground">Nothing needs you right now.</CardContent></Card>
        )}
      </section>

      {warnings.length > 0 && (
        <section aria-labelledby="d-warn">
          <Card className="border-destructive/40"><CardContent className="flex flex-wrap items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 text-destructive" aria-hidden />
            <div className="flex-1">
              <h2 id="d-warn" className="font-medium">Integrations need attention</h2>
              <ul className="text-sm text-muted-foreground">{warnings.map((w) => <li key={w.id}>{w.name}: {healthLabel[w.health]}</li>)}</ul>
            </div>
            <Button variant="outline" nativeButton={false} render={<Link href="/settings" />}>Open Settings</Button>
          </CardContent></Card>
        </section>
      )}

      <WorkspacesPanel />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}><CardContent className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">{s.label}</span><span className="text-3xl font-semibold">{s.value}</span>
          </CardContent></Card>
        ))}
        <Card><CardContent className="flex flex-col gap-1">
          <span className="text-sm text-muted-foreground">Spend this month</span>
          <span className="text-3xl font-semibold">{month ? usd(month.costUsd) : "–"}</span>
          {month && <span className="text-sm text-muted-foreground">{modelCalls(month.calls)}</span>}
        </CardContent></Card>
      </section>

      {runs.loading ? <Loading what="runs" /> : runs.error ? <LoadError what="runs" error={runs.error} reload={runs.reload} /> : !all.length ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
          <p>No runs yet. Start your first one from a pipeline.</p>
          <div className="flex flex-wrap justify-center gap-2"><Button nativeButton={false} render={<Link href="/pipelines" />}>Start a run</Button><Button variant="outline" nativeButton={false} render={<Link href="/onboarding" />}>Finish setup</Button></div>
        </CardContent></Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-xl">Running</CardTitle></CardHeader>
            <CardContent>
              {running.length ? (
                <ul>
                  {running.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                      <Link href={`/runs/${r.id}`} className="font-medium underline-offset-4 hover:underline">{runTitle(r)}</Link>
                      <StatusBadge s={r.status} />
                      <span className="w-full text-sm text-muted-foreground">{[wsTitle(r.workspaceId), r.pipelineTitle ?? r.pipelineName].filter(Boolean).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">Nothing is running.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <CardTitle className="text-xl">Recent runs</CardTitle>
              <Link href="/workflows" className={more}>View all →</Link>
            </CardHeader>
            <CardContent>
              <ul>
                {all.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                    <Link href={`/runs/${r.id}`} className="font-medium underline-offset-4 hover:underline">{runTitle(r)}</Link>
                    <StatusBadge s={r.status} />
                    <span className="ml-auto"><Cost spent={Number(r.spentUsd)} budget={Number(r.budgetUsd)} /></span>
                    <span className="w-full text-sm text-muted-foreground">{[wsTitle(r.workspaceId), new Date(r.createdAt).toLocaleString()].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
