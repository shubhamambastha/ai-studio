"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ListTree, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { NotFoundCard } from "@/components/not-found-card";
import { PageSkeleton } from "@/components/page-skeleton";
import { StartRunButton } from "@/components/start-run";
import { ApiError, describe } from "@/lib/api";
import { fieldKindLabel, fieldsOf, usePipelines, type Pipeline } from "@/lib/pipelines";
import { useApi } from "@/lib/use-api";
import { useWorkspaces, type WorkspaceSummary } from "@/lib/workspaces";

function LoadError({ error, reload }: { error: ApiError; reload: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="flex-1 text-sm">Couldn&apos;t load the pipelines. {describe(error)}</p>
      <Button variant="outline" onClick={reload}>Try again</Button>
    </div>
  );
}

// The pipelines from GET /pipelines. `kinds` keeps only those of some workspaces, for a workspace's home.
export function PipelinesList({ kinds, filterable = false }: { kinds?: WorkspaceSummary["kind"][]; filterable?: boolean }) {
  const { data, error, reload } = usePipelines();
  const wsList = useWorkspaces();
  const workspaces = wsList.data;
  const [q, setQ] = useState("");
  const [ws, setWs] = useState("");

  if (error) return <LoadError error={error} reload={reload} />;
  if (kinds && wsList.error) return <LoadError error={wsList.error} reload={wsList.reload} />;
  if (!data || (kinds && !workspaces))
    return <div role="status" aria-busy="true"><span className="sr-only">Loading pipelines…</span><Skeleton className="h-32 rounded-xl" /></div>;

  const workspace = (id: string) => workspaces?.find((w) => w.id === id);
  const mine = data.filter((p) => !kinds || kinds.includes(workspace(p.workspaceId)?.kind as WorkspaceSummary["kind"]));
  const shown = mine.filter((p) =>
    (!ws || p.workspaceId === ws) && (!q || `${p.title} ${p.name} ${p.description}`.toLowerCase().includes(q.toLowerCase())));

  if (!mine.length)
    return (
      <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
        <ListTree className="size-8" /><p>No pipelines here yet.</p>
        <Button nativeButton={false} render={<Link href="/pipelines/new" />}><Plus /> Create pipeline</Button>
      </CardContent></Card>
    );
  return (
    <div className="flex flex-col gap-4">
      {filterable && (
        <div className="flex flex-wrap gap-2">
          <Input aria-label="Search pipelines" placeholder="Search pipelines" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Workspace" className="h-9 rounded-lg border border-input bg-card px-3 text-sm" value={ws} onChange={(e) => setWs(e.target.value)}>
            <option value="">Workspace: all</option>
            {workspaces?.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
          </select>
        </div>
      )}
      {!shown.length && <p className="text-muted-foreground">No pipelines match.</p>}
      <ul className="grid gap-4 md:grid-cols-2">
        {shown.map((p) => (
          <li key={p.id}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold"><Link href={`/pipelines/${p.id}`} className="underline-offset-4 hover:underline">{p.title ?? p.name}</Link></h2>
                  {workspace(p.workspaceId) && <Badge className="ml-auto bg-secondary text-secondary-foreground">{workspace(p.workspaceId)!.title}</Badge>}
                </div>
                {p.description && <p className="text-sm">{p.description}</p>}
                <div className="mt-auto flex justify-end pt-2"><StartRunButton p={p} /></div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

// One pipeline's page: what it does, the input it asks for, and the steps of one built in the app.
export function PipelineDetail({ id }: { id: string }) {
  const { data: p, error, reload } = useApi<Pipeline>(`/pipelines/${id}`);
  const ws = useWorkspaces().data?.find((w) => w.id === p?.workspaceId);
  if (error?.status === 404) return <NotFoundCard />;
  if (error) return <LoadError error={error} reload={reload} />;
  if (!p) return <PageSkeleton variant="detail" />;
  const fields = fieldsOf(p.inputSchema);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link href="/pipelines" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Pipelines</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{p.title ?? p.name}</h1>
        {ws && <Badge className="bg-secondary text-secondary-foreground">{ws.title}</Badge>}
        <span className="ml-auto flex gap-2">
          {p.steps && <Button variant="outline" nativeButton={false} render={<Link href={`/pipelines/${p.id}/edit`} />}>Edit</Button>}
          <StartRunButton p={p} />
        </span>
      </header>
      {p.description && <p>{p.description}</p>}
      <Card>
        <CardHeader><CardTitle className="text-xl">Input</CardTitle></CardHeader>
        <CardContent>
          {!fields.length && <p className="text-sm text-muted-foreground">This pipeline asks for no input.</p>}
          <ul>
            {fields.map((f) => (
              <li key={f.name} className="border-t py-3 first:border-t-0 first:pt-0">
                <div className="flex items-center gap-2"><span className="font-medium">{f.label}</span><span className="text-xs text-muted-foreground">{fieldKindLabel[f.kind]}{f.required ? " · required" : ""}</span></div>
                {f.help && <div className="text-sm text-muted-foreground">{f.help}</div>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {p.steps && (
        <Card>
          <CardHeader><CardTitle className="text-xl">Steps</CardTitle></CardHeader>
          <CardContent>
            <ol>
              {p.steps.map((s, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                  <span className="flex-1 font-medium">{i + 1}. {s.agent}</span>
                  {(s.approve || i === p.steps!.length - 1) && <span className="text-sm text-muted-foreground">Then waits for your approval</span>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
