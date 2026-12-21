"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api, ApiError, describe } from "@/lib/api";
import { BUDGET, fieldsOf, readInput, type Pipeline } from "@/lib/pipelines";

function StartForm({ p }: { p: Pipeline }) {
  const router = useRouter();
  const fields = fieldsOf(p.inputSchema);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const { input, errors: errs } = readInput(fields, (n) => String(d.get(n) ?? ""));
    const budget = String(d.get("budget") ?? "").trim();
    if (budget && !(BUDGET.test(budget) && Number(budget) > 0)) errs.budget = "Enter an amount above 0, such as 2.00.";
    setErrors(errs);
    setFailure("");
    if (Object.keys(errs).length) return;

    setBusy(true);
    try {
      const run = await api<{ id: string }>("/runs", { method: "POST", body: { pipelineId: p.id, input, ...(budget ? { budgetUsd: budget } : {}) } });
      router.push(`/runs/${run.id}`);
    } catch (err) {
      // The API names fields as "input.topic" or "budgetUsd". Anything it can't pin to a field shows under the form.
      const placed: Record<string, string> = {};
      for (const [k, m] of Object.entries(err instanceof ApiError ? err.fields : {})) {
        const name = k === "budgetUsd" ? "budget" : k.startsWith("input.") ? k.split(".")[1] : "";
        if (name === "budget" || fields.some((f) => f.name === name)) placed[name] ??= m;
      }
      setErrors(placed);
      if (!Object.keys(placed).length) setFailure(describe(err));
      setBusy(false);
    }
  }

  const field = "flex flex-col gap-1.5";
  const props = (name: string) => ({ id: name, name, "aria-invalid": !!errors[name], "aria-describedby": `${name}-h` });
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
      {fields.map((f) => (
        <div key={f.name} className={field}>
          <label htmlFor={f.name} className="text-sm font-medium">{f.label}{f.required && " *"}</label>
          {f.kind === "textarea" || f.kind === "list"
            ? <Textarea {...props(f.name)} defaultValue={f.initial} />
            : <Input {...props(f.name)} type={f.kind === "number" ? "number" : "text"} defaultValue={f.initial} />}
          {f.help && <p id={`${f.name}-h`} className="text-xs text-muted-foreground">{f.help}</p>}
          {errors[f.name] && <p role="alert" className="text-sm text-destructive">{errors[f.name]}</p>}
        </div>
      ))}
      <div className={field}>
        <label htmlFor="budget" className="text-sm font-medium">Budget (USD)</label>
        <Input {...props("budget")} type="number" step="0.01" min="0" placeholder="Default" />
        <p id="budget-h" className="text-xs text-muted-foreground">Leave empty for the default set on the server. The run stops at this amount.</p>
        {errors.budget && <p role="alert" className="text-sm text-destructive">{errors.budget}</p>}
      </div>
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Play />} Start run</Button>
    </form>
  );
}

// The "Start run" button and its side panel with the input form. Used on the list and on each pipeline's page.
export function StartRunButton({ p }: { p: Pipeline }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Start run</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{p.title ?? p.name}</SheetTitle>
            {p.description && <SheetDescription>{p.description}</SheetDescription>}
          </SheetHeader>
          <StartForm p={p} />
        </SheetContent>
      </Sheet>
    </>
  );
}
