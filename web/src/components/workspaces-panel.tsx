"use client";

import Link from "next/link";
import { Boxes } from "lucide-react";
import { Empty, Pulse, WorkspaceTile } from "@/components/accents";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { describe } from "@/lib/api";
import { workspaceHue } from "@/lib/hues";
import { useWorkspaces, workspaceHref } from "@/lib/workspaces";

// The real list from the API: each workspace with its running runs and waiting decisions.
export function WorkspacesPanel() {
  const { data, error, loading, reload } = useWorkspaces();

  return (
    <section aria-labelledby="d-workspaces" className="flex flex-col gap-4">
      <h2 id="d-workspaces" className="text-headline">Workspaces</h2>
      {loading ? (
        <div role="status" aria-busy="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-1">
          <span className="sr-only">Loading workspaces…</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : error ? (
        <Card glow="red" className="border-destructive/40"><CardContent className="flex flex-wrap items-center gap-4">
          <p role="alert" className="flex-1 text-body">Couldn&apos;t load the workspaces. {describe(error)}</p>
          <Button variant="outline" onClick={reload}>Try again</Button>
        </CardContent></Card>
      ) : !data?.length ? (
        <Empty icon={Boxes}><p>No workspaces yet. Run the seed on the API to create them.</p></Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-1">
          {data.map((w) => (
            <li key={w.id}>
              <Link href={workspaceHref[w.kind]} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
                <Card glow={workspaceHue[w.kind]} className="transition-colors hover:bg-muted/50"><CardContent className="flex items-center gap-4">
                  <WorkspaceTile kind={w.kind} />
                  <span className="flex flex-col gap-2">
                    <span className="flex items-center gap-2 text-body font-semibold">{w.title}{w.runningRuns > 0 && <Pulse hue="blue" />}</span>
                    <span className="text-body text-muted-foreground">{w.runningRuns} running · {w.pendingApprovals} waiting for you</span>
                  </span>
                </CardContent></Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
