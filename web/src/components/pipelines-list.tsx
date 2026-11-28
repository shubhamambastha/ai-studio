"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Pipeline } from "@/lib/mock-pipelines";

function StartForm({ p }: { p: Pipeline }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const errs: Record<string, string> = {};
    for (const f of p.fields) if (f.required && !String(d.get(f.name) ?? "").trim()) errs[f.name] = `${f.label} is required.`;
    const budget = Number(d.get("budget"));
    if (!(budget > 0) || budget > p.budget.max) errs.budget = `Enter an amount up to $${p.budget.max}.`;
    setErrors(errs);
    if (!Object.keys(errs).length) router.push("/runs/run-1"); // real app: POST /runs, then open the new run
  }

  const field = "flex flex-col gap-1.5";
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
      {p.fields.map((f) => (
        <div key={f.name} className={field}>
          <label htmlFor={f.name} className="text-sm font-medium">{f.label}{f.required && " *"}</label>
          {f.type === "textarea" ? (
            <Textarea id={f.name} name={f.name} aria-invalid={!!errors[f.name]} aria-describedby={`${f.name}-h`} />
          ) : f.type === "select" ? (
            <select id={f.name} name={f.name} aria-describedby={`${f.name}-h`} className="h-9 rounded-lg border border-input bg-card px-3 text-sm">
              {f.options?.map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <Input id={f.name} name={f.name} aria-invalid={!!errors[f.name]} aria-describedby={`${f.name}-h`} />
          )}
          <p id={`${f.name}-h`} className="text-xs text-muted-foreground">{f.help}</p>
          {errors[f.name] && <p role="alert" className="text-sm text-destructive">{errors[f.name]}</p>}
        </div>
      ))}
      <div className={field}>
        <label htmlFor="budget" className="text-sm font-medium">Budget (USD)</label>
        <Input id="budget" name="budget" type="number" step="0.1" min="0" defaultValue={p.budget.default} aria-invalid={!!errors.budget} aria-describedby="budget-h" />
        <p id="budget-h" className="text-xs text-muted-foreground">Default ${p.budget.default}, maximum ${p.budget.max}. The run stops at this amount.</p>
        {errors.budget && <p role="alert" className="text-sm text-destructive">{errors.budget}</p>}
      </div>
      <Button type="submit"><Play /> Start run</Button>
    </form>
  );
}

export function PipelinesList({ pipelines }: { pipelines: Pipeline[] }) {
  const [open, setOpen] = useState<Pipeline | null>(null);

  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2">
        {pipelines.map((p) => (
          <li key={p.id}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold">{p.name}</h2>
                  <Badge className="ml-auto bg-secondary text-secondary-foreground">{p.workspace}</Badge>
                </div>
                <p className="text-sm">{p.description}</p>
                <p className="text-sm text-muted-foreground">{p.steps.join(", then ")}.</p>
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
                  {p.missingKey ? (
                    <>
                      <p className="flex-1 text-sm text-destructive">
                        {p.missingKey} <Link href="/settings" className="underline">Open Settings</Link>
                      </p>
                      <Button disabled>Start run</Button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-muted-foreground">Budget ${p.budget.default} (max ${p.budget.max})</span>
                      <Button onClick={() => setOpen(p)}>Start run</Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent>
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>{open.name}</SheetTitle>
                <SheetDescription>{open.description}</SheetDescription>
              </SheetHeader>
              <StartForm p={open} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
