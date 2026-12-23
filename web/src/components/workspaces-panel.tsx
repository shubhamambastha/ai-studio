"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { describe } from "@/lib/api";
import { usePendingApprovalList } from "@/lib/approvals";
import { useWorkspaces, workspaceHref } from "@/lib/workspaces";

// The real list from the API: each workspace with its running runs and waiting decisions.
export function WorkspacesPanel() {
  const { data, error, loading, reload } = useWorkspaces();
  const approvals = usePendingApprovalList().data;

  return (
    <section aria-labelledby="d-workspaces" className="flex flex-col gap-3">
      <h2 id="d-workspaces" className="text-xl font-semibold">Workspaces</h2>
      {loading ? (
        <div role="status" aria-busy="true" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <span className="sr-only">Loading workspaces…</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : error ? (
        <Card className="border-destructive/40"><CardContent className="flex flex-wrap items-center gap-3">
          <p role="alert" className="flex-1 text-sm">Couldn&apos;t load the workspaces. {describe(error)}</p>
          <Button variant="outline" onClick={reload}>Try again</Button>
        </CardContent></Card>
      ) : !data?.length ? (
        <Card><CardContent className="py-6 text-center text-muted-foreground">No workspaces yet. Run the seed on the API to create them.</CardContent></Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((w) => (
            <li key={w.id}>
              <Link href={workspaceHref[w.kind]} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
                <Card className="transition-colors hover:bg-muted/50"><CardContent className="flex flex-col gap-1">
                  <span className="text-lg font-semibold">{w.title}</span>
                  <span className="text-sm text-muted-foreground">{w.runningRuns} running · {approvals?.filter((a) => a.workspaceId === w.id).length ?? "–"} waiting for you</span>
                </CardContent></Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
