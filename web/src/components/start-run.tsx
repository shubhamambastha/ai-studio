"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Pipeline } from "@/lib/mock-pipelines";

function StartForm({ p, initial }: { p: Pipeline; initial?: Record<string, string> }) {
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
            <Textarea id={f.name} name={f.name} defaultValue={initial?.[f.name]} aria-invalid={!!errors[f.name]} aria-describedby={`${f.name}-h`} />
          ) : f.type === "select" ? (
            <select id={f.name} name={f.name} defaultValue={initial?.[f.name]} aria-describedby={`${f.name}-h`} className="h-9 rounded-lg border border-input bg-card px-3 text-sm">
              {f.options?.map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <Input id={f.name} name={f.name} defaultValue={initial?.[f.name]} aria-invalid={!!errors[f.name]} aria-describedby={`${f.name}-h`} />
          )}
          <p id={`${f.name}-h`} className="text-xs text-muted-foreground">{f.help}</p>
          {errors[f.name] && <p role="alert" className="text-sm text-destructive">{errors[f.name]}</p>}
        </div>
      ))}
      <div className={field}>
        <label htmlFor="budget" className="text-sm font-medium">Budget (USD)</label>
        <Input id="budget" name="budget" type="number" step="0.1" min="0" defaultValue={initial?.budget ?? p.budget.default} aria-invalid={!!errors.budget} aria-describedby="budget-h" />
        <p id="budget-h" className="text-xs text-muted-foreground">Default ${p.budget.default}, maximum ${p.budget.max}. The run stops at this amount.</p>
        {errors.budget && <p role="alert" className="text-sm text-destructive">{errors.budget}</p>}
      </div>
      <Button type="submit"><Play /> Start run</Button>
    </form>
  );
}

// The "Start run" button and its side panel with the input form. Used on the list and on each pipeline's page.
// `initial` pre-fills the form, for "Run again". The input is only a starting point, so it can still be edited.
export function StartRunButton({ p, initial, label = "Start run", variant, size }: {
  p: Pipeline; initial?: Record<string, string>; label?: string; variant?: "outline"; size?: "sm";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>{label}</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{p.name}</SheetTitle>
            <SheetDescription>{p.description}</SheetDescription>
          </SheetHeader>
          <StartForm p={p} initial={initial} />
        </SheetContent>
      </Sheet>
    </>
  );
}
