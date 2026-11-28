"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Circle, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GatePanel } from "@/components/gate-panel";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import type { run as mockRun, StepState } from "@/lib/mock";

const MAX_REWORKS = 2;
const label: Record<StepState | "cancelled", string> = {
  done: "Done", waiting: "Needs your decision", running: "Running", queued: "Queued", cancelled: "Cancelled",
};
const tone: Record<StepState | "cancelled", string> = {
  done: "bg-secondary text-secondary-foreground",
  waiting: "bg-accent text-accent-foreground",
  running: "bg-primary/15 text-primary",
  queued: "bg-muted text-muted-foreground",
  cancelled: "bg-muted text-muted-foreground",
};

export function RunView({ run }: { run: typeof mockRun }) {
  const [steps, setSteps] = useState<{ id: string; name: string; state: StepState | "cancelled"; duration?: string; cost?: string; detail: string }[]>(run.steps);
  const [selected, setSelected] = useState(run.steps[2].id);
  const [rework, setRework] = useState(0);

  const gate = steps.find((s) => s.state === "waiting");
  const cancelled = steps.some((s) => s.state === "cancelled");
  const status = cancelled ? "cancelled" : gate ? "waiting" : steps.some((s) => s.state === "running") ? "running" : "done";
  const current = steps.find((s) => s.id === selected) ?? steps[0];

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

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{run.name}</h1>
        <Badge className={tone[status]}>{label[status]}</Badge>
        <span className="flex-1 text-sm text-muted-foreground">
          {run.workspace} · ${run.spent.toFixed(2)} / ${run.budget.toFixed(2)} · started {run.startedAt}
        </span>
        {!cancelled && (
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
          {gate && (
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
                      {s.state === "done" ? <Check className="size-4 text-primary" /> : s.state === "running" ? <Loader2 className="size-4 animate-spin text-primary" /> : <Circle className="size-4 text-muted-foreground" />}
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
    </div>
  );
}
