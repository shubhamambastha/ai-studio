"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { PipelinesList } from "@/components/pipelines-list";
import { StatusBadge } from "@/components/runs-list";
import type { ApiError } from "@/lib/api";
import { kindLabel, useArtifacts } from "@/lib/artifacts";
import { useMemories } from "@/lib/memories";
import { runTitle, useRuns } from "@/lib/runs";
import { useWorkspaces, type WorkspaceSummary } from "@/lib/workspaces";

const more = "text-sm font-medium underline-offset-4 hover:underline";
const Muted = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

// A workspace's brand memories (GET /memories needs one workspace per request).
function Brand({ w, named }: { w: WorkspaceSummary; named: boolean }) {
  const { data, error, reload } = useMemories(w.id, "brand");
  if (error) return <LoadError what={`${w.title} brand memory`} error={error} reload={reload} />;
  if (!data) return <Loading what="brand memory" className="h-6" />;
  const label = named && <span className="text-muted-foreground">{w.title}: </span>;
  if (!data.length) return <p className="text-sm text-muted-foreground">{label}No brand memory yet. Add voice and tone rules so agents follow them.</p>;
  return <ul className="list-disc pl-6">{data.slice(0, 2).map((m) => <li key={m.id}>{label}{m.content}</li>)}</ul>;
}

// One workspace's home (or several, for Content Studio): its pipelines, recent runs, artifacts and brand rules, from the API.
export function WorkspaceHome({ title, kinds, blurb, intro }: { title: string; kinds: WorkspaceSummary["kind"][]; blurb: string; intro?: React.ReactNode }) {
  const workspaces = useWorkspaces();
  const allRuns = useRuns();
  const allArtifacts = useArtifacts();
  const mine = (workspaces.data ?? []).filter((w) => kinds.includes(w.kind));
  const ids = mine.map((w) => w.id);
  const runs = (allRuns.data?.items ?? []).filter((r) => ids.includes(r.workspaceId)).slice(0, 3);
  const artifacts = (allArtifacts.data?.items ?? []).filter((a) => a.workspaceId && ids.includes(a.workspaceId)).slice(0, 3);

  // Loading and failure come before "nothing yet": an empty list is only said once the API has answered.
  const waitFor = (what: string, ...results: { data?: unknown; error?: ApiError; reload: () => void }[]) => {
    const failed = results.find((r) => r.error);
    if (failed) return <LoadError what={what} error={failed.error!} reload={failed.reload} />;
    return results.every((r) => r.data) ? null : <Loading what={what} className="h-16" />;
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{blurb}</p>
      </header>

      {intro}

      <section aria-labelledby="ws-pipelines" className="flex flex-col gap-3">
        <h2 id="ws-pipelines" className="text-xl font-semibold">Pipelines</h2>
        <PipelinesList kinds={kinds} />
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle className="text-xl">Recent runs</CardTitle>
            <Link href="/runs" className={more}>View all →</Link>
          </CardHeader>
          <CardContent>
            {waitFor("runs", workspaces, allRuns) ?? (runs.length ? (
              <ul>
                {runs.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                    <Link href={`/runs/${r.id}`} className="font-medium underline-offset-4 hover:underline">{runTitle(r)}</Link>
                    <StatusBadge s={r.status} />
                    <span className="w-full text-sm text-muted-foreground">{r.pipelineTitle ?? r.pipelineName} · {new Date(r.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            ) : <Muted>No runs yet. Start a pipeline above to make your first one.</Muted>)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle className="text-xl">Artifacts</CardTitle>
            <Link href="/artifacts" className={more}>Open artifacts →</Link>
          </CardHeader>
          <CardContent>
            {waitFor("artifacts", workspaces, allArtifacts) ?? (artifacts.length ? (
              <ul>
                {artifacts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                    <Badge className="bg-secondary text-secondary-foreground">{kindLabel(a.kind)}</Badge>
                    <Link href={`/artifacts/${a.id}`} className="font-medium underline-offset-4 hover:underline">{a.title}</Link>
                    <span className="ml-auto text-sm text-muted-foreground">{new Date(a.createdAt).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            ) : <Muted>Artifacts appear here after a run.</Muted>)}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle className="text-xl">Brand</CardTitle>
          <Button variant="outline" nativeButton={false} render={<Link href="/memory" />}>Open brand memory</Button>
        </CardHeader>
        <CardContent>
          {waitFor("brand memory", workspaces) ?? (mine.length
            ? <div className="flex flex-col gap-2">{mine.map((w) => <Brand key={w.id} w={w} named={mine.length > 1} />)}</div>
            : <Muted>This workspace doesn&apos;t exist yet. Run the seed on the API to create it.</Muted>)}
        </CardContent>
      </Card>
    </div>
  );
}
