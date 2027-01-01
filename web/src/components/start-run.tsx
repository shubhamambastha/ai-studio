"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api, ApiError, describe } from "@/lib/api";
import { kindLabel, useArtifacts } from "@/lib/artifacts";
import { BUDGET, fieldsOf, readInput, type Field, type Pipeline } from "@/lib/pipelines";

// Picks one approved artifact of the kind the pipeline asks for.
function ArtifactSelect({ kind, initial, ...props }: { kind: string; initial?: string } & React.ComponentProps<"select">) {
  const { data, error } = useArtifacts(`&kind=${encodeURIComponent(kind)}&approved=true`);
  const cls = "h-11 w-full rounded-lg border border-input bg-card px-2 text-body";
  const what = kindLabel(kind).toLowerCase();
  if (error) return <p role="alert" className="text-body text-destructive">Couldn&apos;t load your approved artifacts. {describe(error)}</p>;
  if (!data) return <select key="loading" {...props} disabled className={cls}><option value="">Loading…</option></select>;
  return (
    <select {...props} defaultValue={initial ?? ""} className={cls}>
      <option value="">{data.items.length ? `Choose an approved ${what}` : `No approved ${what} yet`}</option>
      {data.items.map((a) => <option key={a.id} value={a.id}>{a.title} · {new Date(a.createdAt).toLocaleDateString()}</option>)}
    </select>
  );
}

type Initial = Record<string, string>;

function StartForm({ p, initial = {} }: { p: Pipeline; initial?: Initial }) {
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

  const field = "flex flex-col gap-2";
  const first = (f: Field) => initial[f.name] ?? f.initial;
  const props = (name: string) => ({ id: name, name, "aria-invalid": !!errors[name], "aria-describedby": `${name}-h` });
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
      {fields.map((f) => (
        <div key={f.name} className={field}>
          <label htmlFor={f.name} className="text-body font-semibold">{f.label}{f.required && " *"}</label>
          {f.kind === "artifact" ? <ArtifactSelect {...props(f.name)} kind={f.artifactKind!} initial={first(f)} />
            : f.kind === "textarea" || f.kind === "list"
            ? <Textarea {...props(f.name)} defaultValue={first(f)} />
            : <Input {...props(f.name)} type={f.kind === "number" ? "number" : "text"} defaultValue={first(f)} />}
          {f.help && <p id={`${f.name}-h`} className="text-caption text-muted-foreground">{f.help}</p>}
          {errors[f.name] && <p role="alert" className="text-body text-destructive">{errors[f.name]}</p>}
        </div>
      ))}
      <div className={field}>
        <label htmlFor="budget" className="text-body font-semibold">Budget (USD)</label>
        <Input {...props("budget")} type="number" step="0.01" min="0" placeholder="Default" />
        <p id="budget-h" className="text-caption text-muted-foreground">Leave empty for the default set on the server. The run stops at this amount.</p>
        {errors.budget && <p role="alert" className="text-body text-destructive">{errors.budget}</p>}
      </div>
      {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}
      <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Play />} Start run</Button>
    </form>
  );
}

// The "Start run" button and its side panel with the input form. Used on the list, on each pipeline's page, and on an approved
// artifact a pipeline can start from, which is then filled in.
export function StartRunButton({ p, label = "Start run", initial, variant }: { p: Pipeline; label?: string; initial?: Initial; variant?: "outline" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>{label}</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{p.title ?? p.name}</SheetTitle>
            {p.description && <SheetDescription>{p.description}</SheetDescription>}
          </SheetHeader>
          <StartForm p={p} initial={initial} />
        </SheetContent>
      </Sheet>
    </>
  );
}
