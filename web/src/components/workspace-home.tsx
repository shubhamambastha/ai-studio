"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { IconTile, StatCard } from "@/components/accents";
import { MoreLink } from "@/components/nav-links";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { PageHeader } from "@/components/page-header";
import { PipelinesList } from "@/components/pipelines-list";
import { RunStats } from "@/components/run-stats";
import { RunLine } from "@/components/runs-list";
import type { ApiError } from "@/lib/api";
import { kindLabel, useArtifacts } from "@/lib/artifacts";
import { useMemories } from "@/lib/memories";
import { runTitle, useRuns } from "@/lib/runs";
import { useWorkspaces, workspaceHref, type WorkspaceSummary } from "@/lib/workspaces";

const Muted = ({ children }: { children: React.ReactNode }) => <p className="text-body text-muted-foreground">{children}</p>;

// A workspace's brand memories (GET /memories needs one workspace per request).
function Brand({ w, named }: { w: WorkspaceSummary; named: boolean }) {
  const { data, error, reload } = useMemories(w.id, "brand");
  if (error) return <LoadError what={`${w.title} brand memory`} error={error} reload={reload} />;
  if (!data) return <Loading what="brand memory" className="h-6" />;
  const label = named && <span className="text-muted-foreground">{w.title}: </span>;
  if (!data.length) return <p className="text-body text-muted-foreground">{label}No brand memory yet. Add voice and tone rules so agents follow them.</p>;
  return <ul className="list-disc pl-6">{data.slice(0, 2).map((m) => <li key={m.id}>{label}{m.content}</li>)}</ul>;
}

// One workspace's home (or several, for Content Studio): its pipelines, recent runs, artifacts and brand rules, from the API.
export function WorkspaceHome({ title, kinds, blurb, intro }: { title: string; kinds: WorkspaceSummary["kind"][]; blurb: string; intro?: React.ReactNode }) {
  const workspaces = useWorkspaces();
  const allRuns = useRuns();
  const allArtifacts = useArtifacts();
  const mine = (workspaces.data ?? []).filter((w) => kinds.includes(w.kind));
  const ids = mine.map((w) => w.id);
  const mineRuns = workspaces.data && allRuns.data?.items.filter((r) => ids.includes(r.workspaceId));
  const runs = (mineRuns ?? []).slice(0, 3);
  const waiting = mine.reduce((n, w) => n + w.pendingApprovals, 0);
  const artifacts = (allArtifacts.data?.items ?? []).filter((a) => a.workspaceId && ids.includes(a.workspaceId)).slice(0, 3);

  // Loading and failure come before "nothing yet": an empty list is only said once the API has answered.
  const waitFor = (what: string, ...results: { data?: unknown; error?: ApiError; reload: () => void }[]) => {
    const failed = results.find((r) => r.error);
    if (failed) return <LoadError what={what} error={failed.error!} reload={failed.reload} />;
    return results.every((r) => r.data) ? null : <Loading what={what} className="h-16" />;
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader at={kinds.length === 1 ? workspaceHref[kinds[0]] : "/content-studio"} title={title} hint={blurb} />

      {intro}

      <RunStats runs={mineRuns}>
        <StatCard label="Waiting for you" hue="yellow" hint={<Link href="/approvals" className="tap underline underline-offset-4">Open approvals</Link>}>{workspaces.data ? waiting : "–"}</StatCard>
      </RunStats>

      <section aria-label="Pipelines" className="flex flex-col gap-4">
        {/* Several workspaces: the list has a heading for each */}
        {kinds.length === 1 && <h2 className="text-headline">Pipelines</h2>}
        <PipelinesList kinds={kinds} />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Recent runs</CardTitle>
            <MoreLink href="/runs">View all</MoreLink>
          </CardHeader>
          <CardContent>
            {waitFor("runs", workspaces, allRuns) ?? (runs.length ? (
              <ul>
                {runs.map((r) => (
                  <li key={r.id} className="border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
                    <RunLine r={r} workspace={mine.find((w) => w.id === r.workspaceId)} named={mine.length > 1}
                      title={<Link href={`/runs/${r.id}`} className="tap inline-block font-semibold underline-offset-4 hover:underline">{runTitle(r)}</Link>} />
                  </li>
                ))}
              </ul>
            ) : <Muted>No runs yet. Start a pipeline above to make your first one.</Muted>)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Artifacts</CardTitle>
            <MoreLink href="/artifacts">Open artifacts</MoreLink>
          </CardHeader>
          <CardContent>
            {waitFor("artifacts", workspaces, allArtifacts) ?? (artifacts.length ? (
              <ul>
                {artifacts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
                    <IconTile icon={FileText} kind={mine.find((w) => w.id === a.workspaceId)?.kind} />
                    <Badge className="bg-secondary text-secondary-foreground">{kindLabel(a.kind)}</Badge>
                    <Link href={`/artifacts/${a.id}`} className="tap inline-block font-semibold underline-offset-4 hover:underline">{a.title}</Link>
                    <span className="ml-auto text-body text-muted-foreground">{new Date(a.createdAt).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            ) : <Muted>Artifacts appear here after a run.</Muted>)}
          </CardContent>
        </Card>
      </div>

      <Card glow="yellow">
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Brand</CardTitle>
          <MoreLink href="/memory">Open brand memory</MoreLink>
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
