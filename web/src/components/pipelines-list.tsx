"use client";

import Link from "next/link";
import { useState } from "react";
import { ListTree, Plus } from "lucide-react";
import { Empty, Tile, WorkspaceTile } from "@/components/accents";
import { BackLink, MoreLink } from "@/components/nav-links";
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
import { workspaceHue } from "@/lib/hues";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { useWorkspaces, workspaceHref, type WorkspaceSummary } from "@/lib/workspaces";

function LoadError({ error, reload }: { error: ApiError; reload: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <p role="alert" className="flex-1 text-body">Couldn&apos;t load the pipelines. {describe(error)}</p>
      <Button variant="outline" onClick={reload}>Try again</Button>
    </div>
  );
}

/** A built-in pipeline can't be changed, so its Edit opens a copy. */
const EditButton = ({ p }: { p: Pipeline }) => (
  <Button variant="outline" nativeButton={false} render={<Link href={`/pipelines/${p.id}/edit`} aria-label={`${p.steps ? "Edit" : "Edit a copy of"} ${p.title ?? p.name}`} />}>{p.steps ? "Edit" : "Edit a copy"}</Button>
);

function Cards({ items, kind }: { items: Pipeline[]; kind?: WorkspaceSummary["kind"] }) {
  return (
    <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      {items.map((p) => (
        <li key={p.id}>
          <Card glow={kind && workspaceHue[kind]} className="h-full">
            <CardContent className="flex h-full flex-col gap-4">
              <h3 className="text-headline"><Link href={`/pipelines/${p.id}`} className="tap inline-block underline-offset-4 hover:underline">{p.title ?? p.name}</Link></h3>
              {p.description && <p className="text-body text-muted-foreground">{p.description}</p>}
              <div className="mt-auto flex flex-wrap justify-end gap-2 pt-2"><EditButton p={p} /><StartRunButton p={p} /></div>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

// The pipelines from GET /pipelines, grouped by workspace. `kinds` keeps only those of some workspaces, for a workspace's home;
// with just one the page already names it, so there is no group heading.
export function PipelinesList({ kinds, filterable = false }: { kinds?: WorkspaceSummary["kind"][]; filterable?: boolean }) {
  const { data, error, reload } = usePipelines();
  const wsList = useWorkspaces();
  const workspaces = wsList.data;
  const [q, setQ] = useState("");
  const [ws, setWs] = useState("");

  if (error) return <LoadError error={error} reload={reload} />;
  if (kinds && wsList.error) return <LoadError error={wsList.error} reload={wsList.reload} />;
  if (!data || (!workspaces && !wsList.error)) // wait, so the cards don't jump into their groups
    return <div role="status" aria-busy="true"><span className="sr-only">Loading pipelines…</span><Skeleton className="h-32 rounded-xl" /></div>;

  const workspace = (id: string) => workspaces?.find((w) => w.id === id);
  const mine = data.filter((p) => !kinds || kinds.includes(workspace(p.workspaceId)?.kind as WorkspaceSummary["kind"]));
  const shown = mine.filter((p) =>
    (!ws || p.workspaceId === ws) && (!q || `${p.title} ${p.name} ${p.description}`.toLowerCase().includes(q.toLowerCase())));

  const ungrouped = shown.filter((p) => !workspace(p.workspaceId)); // the workspaces failed to load

  if (!mine.length)
    return (
      <Empty icon={ListTree} hue="aqua"><p>No pipelines here yet.</p>
        <Button nativeButton={false} render={<Link href="/pipelines/new" />}><Plus /> Create pipeline</Button>
      </Empty>
    );
  return (
    <div className="flex flex-col gap-8">
      {filterable && (
        <div className="search-bar">
          <Input aria-label="Search pipelines" placeholder="Search pipelines" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Workspace" className="h-11 rounded-lg border border-input bg-card px-2 text-body" value={ws} onChange={(e) => setWs(e.target.value)}>
            <option value="">Workspace: all</option>
            {workspaces?.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
          </select>
        </div>
      )}
      {!shown.length && <p className="text-muted-foreground">No pipelines match.</p>}
      {kinds?.length === 1 ? <Cards items={shown} kind={kinds[0]} /> : (
        <div className="flex flex-col gap-8">
          {workspaces?.map((w) => {
            const items = shown.filter((p) => p.workspaceId === w.id);
            return items.length > 0 && (
              <section key={w.id} aria-labelledby={`pipelines-${w.id}`} className="flex flex-col gap-4">
                <div className="flex items-center gap-4">
                  <WorkspaceTile kind={w.kind} />
                  <h2 id={`pipelines-${w.id}`} className="flex-1 text-headline">{w.title}</h2>
                  {kinds && <MoreLink href={workspaceHref[w.kind]}>Open {w.title}</MoreLink>}
                </div>
                <Cards items={items} kind={w.kind} />
              </section>
            );
          })}
          {ungrouped.length > 0 && <Cards items={ungrouped} />}
        </div>
      )}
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
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <BackLink href="/pipelines">Pipelines</BackLink>
        <div className="flex flex-wrap items-center gap-4">
          {ws && <WorkspaceTile kind={ws.kind} />}
          <h1 className="text-title">{p.title ?? p.name}</h1>
          {ws && <Badge className="bg-secondary text-secondary-foreground">{ws.title}</Badge>}
          <span className="ml-auto flex gap-2">
            <EditButton p={p} />
            <StartRunButton p={p} />
          </span>
        </div>
        {p.description && <p>{p.description}</p>}
      </header>
      <div className={cn("grid grid-cols-1 items-start gap-6", p.steps && "xl:grid-cols-2")}>
      <Card glow={ws && workspaceHue[ws.kind]}>
        <CardHeader><CardTitle>Input</CardTitle></CardHeader>
        <CardContent>
          {!fields.length && <p className="text-body text-muted-foreground">This pipeline asks for no input.</p>}
          <ul>
            {fields.map((f) => (
              <li key={f.name} className="border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
                <div className="flex items-center gap-2"><span className="font-semibold">{f.label}</span><span className="text-caption text-muted-foreground">{fieldKindLabel[f.kind]}{f.required ? " · required" : ""}</span></div>
                {f.help && <div className="text-body text-muted-foreground">{f.help}</div>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {p.steps && (
        <Card glow="blue">
          <CardHeader><CardTitle>Steps</CardTitle></CardHeader>
          <CardContent>
            <ol>
              {p.steps.map((s, i) => (
                <li key={i} className="flex flex-wrap items-center gap-4 border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
                  <Tile hue="blue" className="font-semibold tabular-nums">{i + 1}</Tile>
                  <span className="flex-1 font-semibold">{s.agent}</span>
                  {(s.approve || i === p.steps!.length - 1) && <span className="text-body text-muted-foreground">Then waits for your approval</span>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
      </div>
    </div>
  );
}
