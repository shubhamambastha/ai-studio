"use client";

import { useEffect, useState } from "react";
import { Check, Circle, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ApprovalCard } from "@/components/approvals-list";
import { tokens, usd } from "@/components/model-status";
import { NotFoundCard } from "@/components/not-found-card";
import { PageSkeleton } from "@/components/page-skeleton";
import { api, describe } from "@/lib/api";
import { runTone } from "@/lib/format";
import type { RunStatus as Label } from "@/lib/mock-runs";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";

type Status = "queued" | "running" | "waiting_approval" | "done" | "failed" | "cancelled" | "skipped";
type Step = { id: string; name: string; status: Status; attempts: number; model: string | null; inputTokens: number; outputTokens: number; costUsd: string; error: string | null };
// GET /runs/:id (docs/api.md, api/src/runs/runs.repository.ts). Money is a decimal string.
export type Run = {
  id: string; workspaceId: string; pipelineName: string; pipelineTitle: string | null; status: Status; input: Record<string, unknown>;
  budgetUsd: string; spentUsd: string; cancelRequested: boolean; error: string | null; createdAt: string; steps: Step[];
  approvals: { id: string; requestedAction: string; decision: string; createdAt: string }[];
  totals: { modelCalls: number; toolCalls: number; inputTokens: number; outputTokens: number };
};

const LABEL: Record<Status, string> = {
  queued: "Queued", running: "Running", waiting_approval: "Needs your decision", done: "Done", failed: "Failed", cancelled: "Cancelled", skipped: "Skipped",
};
const StatusBadge = ({ s }: { s: Status }) => <Badge className={runTone[(s === "skipped" ? "Cancelled" : LABEL[s]) as Label]}>{LABEL[s]}</Badge>;
const human = (name: string) => { const s = name.replaceAll("_", " "); return s[0].toUpperCase() + s.slice(1); };
const active = (s: Status) => s === "queued" || s === "running" || s === "waiting_approval";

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
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
        <p role="alert" className="flex-1 text-sm">Couldn&apos;t load the run. {describe(error)}</p>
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
  const used = run.totals.inputTokens + run.totals.outputTokens;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{typeof about === "string" ? about : pipeline}</h1>
        <StatusBadge s={run.status} />
        {run.cancelRequested && active(run.status) && <span className="text-sm text-muted-foreground">Cancelling…</span>}
        {active(run.status) && !run.cancelRequested && (
          <Button variant="outline" className="ml-auto border-destructive text-destructive" onClick={() => setCancelAsk(true)}>Cancel run</Button>
        )}
      </header>
      <p className="text-sm text-muted-foreground">
        {[ws?.title, pipeline, `${usd(Number(run.spentUsd))} of ${usd(Number(run.budgetUsd))}`, `${run.totals.modelCalls} model calls`,
          used ? `${tokens(used)} tokens` : null, `started ${new Date(run.createdAt).toLocaleString()}`].filter(Boolean).join(" · ")}
      </p>
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      {error && <p role="alert" className="text-sm text-destructive">Couldn&apos;t refresh the run. {describe(error)}</p>}

      {run.status === "failed" && (
        <Card className="border-destructive/40">
          <CardHeader className="flex items-center gap-2">
            <XCircle className="size-5 text-destructive" aria-hidden />
            <CardTitle className="text-xl">{failed ? `${human(failed.name)} failed` : "The run failed"}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm">{run.error ?? failed?.error ?? "No reason was recorded."}</p>
            {failed && (
              <>
                <p className="text-sm text-muted-foreground">Retrying runs only this step again. Everything finished before it is kept.</p>
                <div><Button onClick={() => setRetryAsk(true)}>Retry step</Button></div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {pending && (
        <ApprovalCard key={pending.id} onDone={reload} a={{
          id: pending.id, runId: run.id, workspaceTitle: ws?.title ?? "", pipelineName: pipeline, runInput: run.input,
          requestedAction: pending.requestedAction, createdAt: pending.createdAt,
        }} />
      )}

      <Card>
        <CardHeader><CardTitle className="text-xl">Steps</CardTitle></CardHeader>
        <CardContent>
          {run.steps.length ? (
            <ul>
              {run.steps.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
                  {s.status === "done" ? <Check className="size-4 text-primary" /> : s.status === "running" ? <Loader2 className="size-4 animate-spin text-primary" />
                    : s.status === "failed" ? <XCircle className="size-4 text-destructive" /> : <Circle className="size-4 text-muted-foreground" />}
                  <span className="flex-1 font-medium">{human(s.name)}</span>
                  <span className="text-sm text-muted-foreground">
                    {[s.model, `${usd(Number(s.costUsd))}`, s.attempts > 1 ? `${s.attempts} attempts` : null].filter(Boolean).join(" · ")}
                  </span>
                  <StatusBadge s={s.status} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Steps show here as the run reaches them.</p>}
        </CardContent>
      </Card>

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
