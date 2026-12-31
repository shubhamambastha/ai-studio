"use client";

import Link from "next/link";
import { ArrowLeft, Clapperboard } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ContentView } from "@/components/artifact-viewer";
import { LoadError, Loading } from "@/components/load-state";
import { NotFoundCard } from "@/components/not-found-card";
import { PageSkeleton } from "@/components/page-skeleton";
import { useArtifacts, type Artifact } from "@/lib/artifacts";
import { runTitle, type Run } from "@/lib/runs";
import { useApi } from "@/lib/use-api";

// A run's cut plans, newest first: the latest in full, the earlier ones as links. No pipeline makes cut plans yet, so this is
// empty until the footage pipeline exists (docs/pipelines/footage-pipeline.md). Preview, storyboard and assistant come with it.
export function RunEdit({ id }: { id: string }) {
  const run = useApi<Run>(`/runs/${id}`);
  const plans = useArtifacts(`&runId=${id}&kind=cut_plan`);
  const [latest, ...older] = plans.data?.items ?? [];
  const plan = useApi<Artifact>(latest ? `/artifacts/${latest.id}` : null);
  const failed = [run, plans, plan].find((r) => r.error);

  if (run.error?.status === 404) return <NotFoundCard />;
  if (failed) return <LoadError what="edit" error={failed.error!} reload={failed.reload} />;
  if (!run.data || !plans.data) return <PageSkeleton variant="detail" />;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href={`/runs/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Run</Link>
      <h1 className="text-2xl font-semibold">{runTitle(run.data)}: editing</h1>

      {!latest ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-center text-muted-foreground">
          <Clapperboard className="size-8" />
          <p>This run has no cut plan yet. One appears here when a run plans a cut from your footage.</p>
          <Button variant="outline" nativeButton={false} render={<Link href={`/runs/${id}`} />}>Back to the run</Button>
        </CardContent></Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-xl">Latest cut plan</CardTitle>
            {latest.approved && <Badge className="bg-accent text-accent-foreground">Approved</Badge>}
            <span className="ml-auto text-sm text-muted-foreground">{new Date(latest.createdAt).toLocaleString()}</span>
          </CardHeader>
          <CardContent>{plan.data ? <ContentView v={plan.data.content} /> : <Loading what="cut plan" />}</CardContent>
        </Card>
      )}

      {older.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-xl">Earlier versions</CardTitle></CardHeader>
          <CardContent><ul className="flex flex-col gap-2">
            {older.map((a) => <li key={a.id}><Link href={`/artifacts/${a.id}`} className="font-medium underline-offset-4 hover:underline">{new Date(a.createdAt).toLocaleString()}</Link></li>)}
          </ul></CardContent>
        </Card>
      )}
    </div>
  );
}
