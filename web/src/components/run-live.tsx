"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Circle, Loader2, XCircle } from "lucide-react";
import { WorkspaceTile } from "@/components/accents";
import { MoreLink } from "@/components/nav-links";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadError, Loading } from "@/components/load-state";
import { ApprovalCard } from "@/components/approvals-list";
import { usd } from "@/components/model-status";
import { StatusBadge } from "@/components/runs-list";
import { NotFoundCard } from "@/components/not-found-card";
import { PageSkeleton } from "@/components/page-skeleton";
import { api, describe } from "@/lib/api";
import { kindLabel, useArtifacts } from "@/lib/artifacts";
import type { Run, RunStatus } from "@/lib/runs";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { useWorkspaces } from "@/lib/workspaces";

const human = (name: string) => { const s = name.replaceAll("_", " "); return s[0].toUpperCase() + s.slice(1); };
const active = (s: RunStatus) => s === "queued" || s === "running" || s === "waiting_approval";

// What a finished run made, newest first: the last artifact is the result, the earlier ones led to it.
function Output({ runId }: { runId: string }) {
  const { data, error, reload } = useArtifacts(`&runId=${runId}`);
  if (error) return <LoadError what="output" error={error} reload={reload} />;
  if (!data) return <Loading what="output" />;
  const [result, ...earlier] = data.items;
  if (!result) return <p className="text-body text-muted-foreground">This run finished without an output.</p>;
  return (
    <section aria-label="Output" className="flex flex-col gap-2">
      <Card glow="aqua" className="ring-2 ring-primary"><CardContent className="flex flex-wrap items-end gap-4 px-6 py-2">
        <div className="flex min-w-60 flex-1 flex-col gap-2">
          <h2 className="text-headline">{result.title}</h2>
          <p className="text-body text-muted-foreground">{kindLabel(result.kind)}{result.approved && " · Approved"}</p>
        </div>
        <Button size="lg" className="px-6" nativeButton={false} render={<Link href={`/artifacts/${result.id}`} />}>Open output</Button>
      </CardContent></Card>
      {earlier.length > 0 && (
        <p className="text-body text-muted-foreground">Made along the way: {earlier.map((a, i) => (
          <span key={a.id}>{i > 0 && ", "}<Link href={`/artifacts/${a.id}`} className="underline underline-offset-4">{kindLabel(a.kind)}</Link></span>
        ))}</p>
      )}
    </section>
  );
}

// A real run, from GET /runs/:id. A waiting gate is decided here with the same card as the Approvals screen.
export function LiveRun({ id }: { id: string }) {
  const { data, error, reload } = useApi<Run>(`/runs/${id}`);
  const [run, setRun] = useState<Run>();
  if (data && data !== run) setRun(data); // keeps the last answer on screen while a refresh is in flight
  const ws = useWorkspaces().data?.find((w) => w.id === run?.workspaceId);
  const [failure, setFailure] = useState("");
  const [retryAsk, setRetryAsk] = useState(false);
  const [cancelAsk, setCancelAsk] = useState(false);

  // ponytail: polls while the worker has something to do. GET /runs/:id/events could push instead, if 3 s is too slow.
  const working = !!run && (run.status === "queued" || run.status === "running" || (run.cancelRequested && active(run.status)));
  useEffect(() => {
    if (!working) return;
    const t = setInterval(reload, 3000);
    return () => clearInterval(t);
  }, [working, reload]);

  if (error?.status === 404) return <NotFoundCard />;
  if (!run)
    return error ? (
      <div className="flex flex-wrap items-center gap-4">
        <p role="alert" className="flex-1 text-body">Couldn&apos;t load the run. {describe(error)}</p>
        <Button variant="outline" onClick={reload}>Try again</Button>
      </div>
    ) : <PageSkeleton variant="detail" />;

  async function act(path: string) {
    setFailure("");
    try { await api(`/runs/${id}${path}`, { method: "POST" }); reload(); } catch (e) { setFailure(describe(e)); }
  }

  const about = run.input.topic ?? run.input.idea;
  const pipeline = run.pipelineTitle ?? run.pipelineName;
  const failed = run.status === "failed" ? run.steps.find((s) => s.status === "failed") : undefined;
  const pending = run.status === "waiting_approval" ? run.approvals.find((a) => a.decision === "pending") : undefined;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-4">
          {ws && <WorkspaceTile kind={ws.kind} />}
          <h1 className="text-title">{typeof about === "string" ? about : pipeline}</h1>
          <StatusBadge s={run.status} />
          {run.cancelRequested && active(run.status) && <span className="text-body text-muted-foreground">Cancelling…</span>}
          {active(run.status) && !run.cancelRequested && (
            <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setCancelAsk(true)}>Cancel run</Button>
          )}
        </div>
        <p className="text-body text-muted-foreground">
          {[ws?.title, pipeline, `${usd(Number(run.spentUsd))} of ${usd(Number(run.budgetUsd))}`, `started ${new Date(run.createdAt).toLocaleString()}`].filter(Boolean).join(" · ")}
        </p>
      </header>
      {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}
      {error && <p role="alert" className="text-body text-destructive">Couldn&apos;t refresh the run. {describe(error)}</p>}

      <div className={cn("grid grid-cols-1 items-start gap-6", (pending || run.status === "failed" || run.status === "done") && "xl:grid-cols-[minmax(0,1fr)_24rem]")}>
      {run.status === "failed" && (
        <Card glow="red" className="border-destructive/40">
          <CardHeader className="flex items-center gap-2">
            <XCircle className="size-5 text-destructive" aria-hidden />
            <CardTitle>{failed ? `${human(failed.name)} failed` : "The run failed"}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-body">{run.error ?? failed?.error ?? "No reason was recorded."}</p>
            {failed && (
              <>
                <p className="text-body text-muted-foreground">Retrying runs only this step again. Everything finished before it is kept.</p>
                <div><Button onClick={() => setRetryAsk(true)}>Retry step</Button></div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {run.status === "done" && <Output runId={id} />}

      {pending && (
        <ApprovalCard key={pending.id} onDone={reload} a={{
          id: pending.id, runId: run.id, workspaceTitle: ws?.title ?? "", pipelineName: pipeline, runInput: run.input,
          requestedAction: pending.requestedAction, createdAt: pending.createdAt,
        }} />
      )}

      <Card glow="blue">
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Steps</CardTitle>
          <MoreLink href={`/runs/${id}/history`}>Execution history</MoreLink>
        </CardHeader>
        <CardContent>
          {run.steps.length ? (
            <ul>
              {run.steps.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
                  {s.status === "done" ? <Check className="size-4 text-primary" /> : s.status === "running" ? <Loader2 className="size-4 animate-spin text-primary" />
                    : s.status === "failed" ? <XCircle className="size-4 text-destructive" /> : <Circle className="size-4 text-muted-foreground" />}
                  <span className="flex-1 font-semibold">{human(s.name)}</span>
                  <StatusBadge s={s.status} />
                  <span className="w-full text-body text-muted-foreground">
                    {[s.model, `${usd(Number(s.costUsd))}`, s.attempts > 1 ? `${s.attempts} attempts` : null].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-body text-muted-foreground">Steps show here as the run reaches them.</p>}
        </CardContent>
      </Card>
      </div>

      <AlertDialog open={cancelAsk} onOpenChange={setCancelAsk}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this run?</AlertDialogTitle>
            <AlertDialogDescription>Finished steps are kept. Remaining steps will not run.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep running</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setCancelAsk(false); void act("/cancel"); }}>Cancel run</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={retryAsk} onOpenChange={setRetryAsk}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Retry “{failed && human(failed.name)}”?</AlertDialogTitle>
            <AlertDialogDescription>It runs again with the same input. Earlier outputs are kept, and the new attempt counts toward the run&apos;s budget.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setRetryAsk(false); if (failed) void act(`/steps/${failed.id}/retry`); }}>Retry step</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
