"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Circle, Film, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GatePanel } from "@/components/gate-panel";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import type { RunDetail, RunStep, StepState } from "@/lib/mock";

const MAX_REWORKS = 2;
type State = StepState | "cancelled";
const label: Record<State, string> = {
  done: "Done", waiting: "Needs your decision", running: "Running", queued: "Queued", failed: "Failed", cancelled: "Cancelled",
};
const tone: Record<State, string> = {
  done: "bg-secondary text-secondary-foreground",
  waiting: "bg-accent text-accent-foreground",
  running: "bg-primary/15 text-[#005A8A] dark:text-primary",
  queued: "bg-muted text-muted-foreground",
  failed: "bg-destructive/15 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

export function RunView({ run }: { run: RunDetail }) {
  const [steps, setSteps] = useState<(Omit<RunStep, "state"> & { state: State })[]>(run.steps);
  const [selected, setSelected] = useState((run.steps.find((s) => s.state === "waiting" || s.state === "failed") ?? run.steps[0]).id);
  const [rework, setRework] = useState(0);
  const [retryAsk, setRetryAsk] = useState(false);

  const gate = steps.find((s) => s.state === "waiting");
  const failed = steps.find((s) => s.state === "failed");
  const cancelled = steps.some((s) => s.state === "cancelled");
  const status: State = cancelled ? "cancelled" : failed ? "failed" : gate ? "waiting" : steps.some((s) => s.state === "running") ? "running" : steps.every((s) => s.state === "done") ? "done" : "queued";
  const current = steps.find((s) => s.id === selected) ?? steps[0];
  const canCancel = status !== "cancelled" && status !== "done";

  function approve() {
    if (!gate) return;
    setSteps((ss) => {
      const i = ss.findIndex((s) => s.id === gate.id);
      return ss.map((s, j) => (j === i ? { ...s, state: "done" } : j === i + 1 ? { ...s, state: "running" } : s));
    });
  }
  function reject() {
    setRework((n) => n + 1); // real app: POST the note, then the API reruns the step with it
  }
  function cancel() {
    setSteps((ss) => ss.map((s) => (s.state === "done" ? s : { ...s, state: "cancelled" })));
  }
  // Earlier outputs are kept. Only the failed step runs again. Real app: POST /runs/:id/steps/:stepId/retry.
  function retry() {
    if (!failed) return;
    setSteps((ss) => ss.map((s) => (s.id === failed.id ? { ...s, state: "running", error: undefined, detail: `Retrying. Attempt ${(s.retries ?? 0) + 2}.` } : s)));
    setRetryAsk(false);
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{run.name}</h1>
        <Badge className={tone[status]}>{label[status]}</Badge>
        <span className="flex-1 text-sm text-muted-foreground">
          {run.workspace} · ${run.spent.toFixed(2)} / ${run.budget.toFixed(2)} · started {run.startedAt}
        </span>
        {run.pipeline === "Footage to edit package" && (
          <Button variant="outline" nativeButton={false} render={<Link href={`/runs/${run.id}/edit`} />}><Film /> Open editing workspace</Button>
        )}
        {canCancel && (
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="outline" className="border-destructive text-destructive" />}>Cancel run</AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancel this run?</AlertDialogTitle>
                <AlertDialogDescription>Finished steps are kept. Remaining steps will not run.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep running</AlertDialogCancel>
                <AlertDialogAction onClick={cancel}>Cancel run</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-4">
          {failed && !cancelled && (
            <Card className="border-destructive/40">
              <CardHeader className="flex items-center gap-2">
                <XCircle className="size-5 text-destructive" aria-hidden />
                <CardTitle className="text-xl">{failed.name} failed</CardTitle>
                {(failed.retries ?? 0) > 0 && <span className="ml-auto text-sm text-muted-foreground">{failed.retries} {failed.retries === 1 ? "retry" : "retries"} used</span>}
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p role="alert" className="text-sm">{failed.error?.summary}</p>
                {failed.error && (
                  <details className="text-sm text-muted-foreground">
                    <summary className="cursor-pointer">Show details</summary>
                    <p className="mt-1">{failed.error.details}</p>
                  </details>
                )}
                <p className="text-sm text-muted-foreground">Retrying runs only this step again. Everything finished before it is kept.</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setRetryAsk(true)}>Retry step</Button>
                  <Button variant="outline" nativeButton={false} render={<Link href={`/runs/${run.id}/history`} />}>Open execution history</Button>
                </div>
              </CardContent>
            </Card>
          )}

          {gate && run.gate && (
            <GatePanel title={run.gate.title} rework={rework} maxReworks={MAX_REWORKS} approveLabel="Approve cut"
              onApprove={approve} onReject={reject} onCancel={cancel}>
              <div className="grid h-40 place-items-center rounded-lg bg-card text-sm text-muted-foreground">
                Preview: {run.gate.summary}
              </div>
            </GatePanel>
          )}

          <Card>
            <CardHeader><CardTitle className="text-xl">Timeline</CardTitle></CardHeader>
            <CardContent>
              <ul>
                {steps.map((s) => (
                  <li key={s.id} className="border-t first:border-t-0">
                    <button onClick={() => setSelected(s.id)} aria-current={s.id === selected}
                      className={cn("flex w-full items-center gap-3 rounded-md px-2 py-3 text-left hover:bg-muted", s.id === selected && "bg-muted")}>
                      {s.state === "done" ? <Check className="size-4 text-primary" /> : s.state === "running" ? <Loader2 className="size-4 animate-spin text-primary" /> : s.state === "failed" ? <XCircle className="size-4 text-destructive" /> : <Circle className="size-4 text-muted-foreground" />}
                      <span className="flex-1 font-medium">{s.name}</span>
                      {s.duration && <span className="text-sm text-muted-foreground">{s.duration} · {s.cost}</span>}
                      <Badge className={tone[s.state]}>{label[s.state]}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader><CardTitle>Step detail</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <div className="font-medium">{current.name}</div>
            <div className="text-muted-foreground">{current.detail}</div>
            {rework > 0 && current.state === "waiting" && <div className="text-muted-foreground">Reworked {rework} time{rework > 1 ? "s" : ""}</div>}
            <Link href={`/runs/${run.id}/history`} className="mt-2 font-medium underline underline-offset-4">Execution history →</Link>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={retryAsk} onOpenChange={setRetryAsk}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Retry “{failed?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>It runs again with the same input. Earlier outputs are kept, and the cost of the new attempt counts toward the run&apos;s budget.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction onClick={retry}>Retry step</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
