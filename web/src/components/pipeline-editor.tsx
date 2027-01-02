"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, GripVertical, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadError, Loading } from "@/components/load-state";
import { NotFoundCard } from "@/components/not-found-card";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { outputSchemas, type AgentSummary } from "@/lib/agents";
import { api, ApiError, describe } from "@/lib/api";
import { kindLabel } from "@/lib/artifacts";
import { copyOf, fieldKindLabel, place, type Pipeline, type PipelineInput, type PipelineStep } from "@/lib/pipelines";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";
import { cn } from "@/lib/utils";

// `id` only keeps a row's place on screen while the list is reordered. It is never sent.
type Row<T> = T & { id: number };
type Form = { workspaceId: string; title: string; description: string; inputs: Row<PipelineInput>[]; steps: Row<PipelineStep>[] };
let nextId = 0;
const row = <T,>(x: T): Row<T> => ({ ...x, id: nextId++ });
const unrow = <T,>(rows: Row<T>[]) => rows.map((r) => ({ ...r, id: undefined })); // JSON leaves an undefined key out

const formOf = (p?: Pipeline): Form => ({
  workspaceId: p?.workspaceId ?? "", title: p?.title ?? "", description: p?.description ?? "",
  inputs: (p?.inputs ?? [{ label: "Topic", kind: "text", required: true }]).map(row), steps: (p?.steps ?? []).map(row),
});
const bodyOf = (f: Form) => ({ title: f.title.trim(), description: f.description.trim(), inputs: unrow(f.inputs), steps: unrow(f.steps) });

const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";

/** Builds a pipeline (POST /pipelines), filled in from `copy` if given, or saves the next version of one (PUT /pipelines/:id). */
export function PipelineEditor({ pipeline, copy }: { pipeline?: Pipeline; copy?: Pipeline }) {
  const router = useRouter();
  const workspaces = useWorkspaces().data ?? [];
  const [initial] = useState(() => formOf(pipeline ?? copy));
  const [f, setF] = useState(initial);
  const agents = useApi<AgentSummary[]>(f.workspaceId ? `/agents?workspaceId=${f.workspaceId}` : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState(false);
  const [drag, setDrag] = useState<number | string | null>(null); // a step's index, or an agent's name from the list
  const [over, setOver] = useState<number | null>(null); // where a drop would land
  const dirty = JSON.stringify({ w: f.workspaceId, ...bodyOf(f) }) !== JSON.stringify({ w: initial.workspaceId, ...bodyOf(initial) });
  const from = pipeline ?? copy;
  const done = from ? `/pipelines/${from.id}` : "/pipelines";
  const usable = (agents.data ?? []).filter((a) => a.enabled);

  useEffect(() => {
    if (!dirty || busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, busy]);

  // Errors are keyed by position ("steps.1.agent"), so they are dropped once rows move.
  const set = (patch: Partial<Form>) => { setF((x) => ({ ...x, ...patch })); setErrors({}); };
  const setInput = (i: number, patch: Partial<PipelineInput>) => set({ inputs: f.inputs.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const move = (from: number, to: number) => set({ steps: place(f.steps, from, to) });
  const add = (agent: string, at = f.steps.length) => set({ steps: place(f.steps, row({ agent, approve: false }), at) });

  const endDrag = () => { setDrag(null); setOver(null); };
  function drop(e: React.DragEvent) {
    e.preventDefault();
    if (typeof drag === "string") add(drag, over ?? undefined);
    else if (drag !== null && over !== null) move(drag, over);
    endDrag();
  }
  const dragProps = (what: number | string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData("text/plain", String(what)); e.dataTransfer.effectAllowed = "move"; setDrag(what); },
    onDragEnd: endDrag,
  });

  const err = (k: string) => errors[k] && <p id={`${k}-e`} role="alert" className="text-body text-destructive">{errors[k]}</p>;
  const aria = (k: string) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${k}-e` : undefined });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.workspaceId) errs.workspaceId = "Pick a workspace.";
    if (!f.title.trim()) errs.title = "Name is required.";
    f.inputs.forEach((x, i) => { if (!x.label.trim()) errs[`inputs.${i}.label`] = "Give this field a name."; });
    if (!f.inputs.length) errs.inputs = "Add at least one field.";
    if (!f.steps.length) errs.steps = "Add at least one step.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const saved = pipeline
        ? await api<Pipeline>(`/pipelines/${pipeline.id}`, { method: "PUT", body: bodyOf(f) })
        : await api<Pipeline>("/pipelines", { method: "POST", body: { workspaceId: f.workspaceId, ...bodyOf(f) } });
      router.push(`/pipelines/${saved.id}`);
    } catch (x) {
      const fields = x instanceof ApiError ? x.fields : {};
      setErrors(x instanceof ApiError && x.code === "PIPELINE_NAME_TAKEN" ? { title: describe(x) } : { ...fields, form: describe(x) });
      setBusy(false);
    }
  }

  const line = <li key="line" aria-hidden className="pointer-events-none h-1 rounded-full bg-primary" />;
  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-8">
      {pipeline && <p className="rounded-lg bg-muted px-4 py-2 text-body">Saving makes version {pipeline.version + 1}. Runs already started keep the version they started with.</p>}

      <Card glow="blue">
        <CardHeader><CardTitle>About</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2"><label htmlFor="title" className="text-body font-semibold">Name</label>
            <Input id="title" maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} {...aria("title")} />{err("title")}</div>
          <div className="flex flex-col gap-2"><label htmlFor="workspaceId" className="text-body font-semibold">Workspace</label>
            {/* Agents belong to a workspace, so another one starts with no steps. */}
            <select id="workspaceId" className={selectCls} value={f.workspaceId} disabled={!!pipeline} onChange={(e) => set({ workspaceId: e.target.value, steps: [] })} {...aria("workspaceId")}>
              <option value="">Pick a workspace</option>
              {workspaces.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
            </select>{err("workspaceId")}</div>
          <div className="flex flex-col gap-2 sm:col-span-2"><label htmlFor="description" className="text-body font-semibold">Description (optional)</label>
            <Input id="description" maxLength={500} value={f.description} onChange={(e) => set({ description: e.target.value })} {...aria("description")} />{err("description")}</div>
        </CardContent>
      </Card>

      <Card glow="yellow">
        <CardHeader><CardTitle>Start form</CardTitle><CardDescription>What you fill in to start a run. Every step can read it.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ul className="flex flex-col gap-4">
            {f.inputs.map((x, i) => (
              <li key={x.id} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`Field ${i + 1} name`} placeholder="Field name" maxLength={60} className="min-w-40 flex-1" value={x.label} onChange={(e) => setInput(i, { label: e.target.value })} {...aria(`inputs.${i}.label`)} />
                  <select aria-label={`Field ${i + 1} type`} className={selectCls} value={x.kind}
                    onChange={(e) => { const kind = e.target.value as PipelineInput["kind"]; setInput(i, { kind, artifactKind: kind === "artifact" ? "script" : undefined }); }}>
                    {Object.entries(fieldKindLabel).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                  </select>
                  {x.kind === "artifact" ? (
                    <select aria-label={`Field ${i + 1} artifact kind`} className={selectCls} value={x.artifactKind} onChange={(e) => setInput(i, { artifactKind: e.target.value })} {...aria(`inputs.${i}.artifactKind`)}>
                      {[...outputSchemas, "text"].map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
                    </select>
                  ) : (
                    <label className="flex min-h-11 items-center gap-2 text-body"><input type="checkbox" className="size-4 accent-primary" checked={x.required} onChange={(e) => setInput(i, { required: e.target.checked })} /> Required</label>
                  )}
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove field ${i + 1}`} onClick={() => set({ inputs: f.inputs.filter((_, j) => j !== i) })}><Trash2 /></Button>
                </div>
                {err(`inputs.${i}.label`)}{err(`inputs.${i}.artifactKind`)}
              </li>
            ))}
          </ul>
          {err("inputs")}
          <div><Button type="button" variant="outline" disabled={f.inputs.length >= 10} onClick={() => set({ inputs: [...f.inputs, row({ label: "", kind: "text", required: true })] })}><Plus /> Add field</Button></div>
        </CardContent>
      </Card>

      <Card glow="aqua">
        <CardHeader><CardTitle>Steps</CardTitle><CardDescription>Drag agents in, or use Add. They run top to bottom, and each one reads the output of every step above it.</CardDescription></CardHeader>
        <CardContent className="grid items-start gap-6 md:grid-cols-[16rem_1fr]">
          <section aria-label="Agents" className="flex flex-col gap-2">
            {!f.workspaceId ? <p className="text-body text-muted-foreground">Pick a workspace to see its agents.</p>
              : agents.error ? <LoadError what="agents" error={agents.error} reload={agents.reload} />
              : !agents.data ? <Loading what="agents" />
              : !usable.length ? <p className="text-body text-muted-foreground">No enabled agents in this workspace. <Link href="/agents" className="underline">Open agents</Link></p>
              : (
                <ul className="flex flex-col gap-2">
                  {usable.map((a) => (
                    <li key={a.id} {...dragProps(a.name)} title={a.purpose} className="flex cursor-grab items-center gap-2 rounded-lg border px-2 py-2">
                      <GripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="flex-1 text-body font-semibold">{a.name}</span>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Add ${a.name}`} disabled={f.steps.length >= 12} onClick={() => add(a.name)}><Plus /> Add</Button>
                    </li>
                  ))}
                </ul>
              )}
          </section>

          <div className="flex flex-col gap-2">
            <ol aria-label="Steps in order" onDrop={drop} onDragOver={(e) => { if (drag === null) return; e.preventDefault(); if (e.target === e.currentTarget && !f.steps.length) setOver(0); }}
              className={cn("flex min-h-24 flex-col gap-2 rounded-lg", !f.steps.length && "items-center justify-center border-2 border-dashed", !f.steps.length && over !== null && "border-primary")}>
              {!f.steps.length && <li className="pointer-events-none text-body text-muted-foreground">Drop an agent here</li>}
              {f.steps.map((s, i) => {
                const final = i === f.steps.length - 1;
                return [
                  over === i && line,
                  <li key={s.id} {...dragProps(i)}
                    onDragOver={(e) => { if (drag === null) return; const r = e.currentTarget.getBoundingClientRect(); setOver(e.clientY > r.top + r.height / 2 ? i + 1 : i); }}
                    className={cn("flex cursor-grab flex-col gap-2 rounded-lg border bg-card px-4 py-2", drag === i && "opacity-50")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <GripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="flex-1 font-semibold">{i + 1}. {s.agent}</span>
                      <label className="flex min-h-11 items-center gap-2 text-body">
                        <input type="checkbox" className="size-4 accent-primary" checked={final || s.approve} disabled={final}
                          onChange={(e) => set({ steps: f.steps.map((x, j) => (j === i ? { ...x, approve: e.target.checked } : x)) })} />
                        Wait for my approval
                      </label>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Move ${s.agent} up`} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp /></Button>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Move ${s.agent} down`} disabled={final} onClick={() => move(i, i + 2)}><ArrowDown /></Button>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${s.agent}`} onClick={() => set({ steps: f.steps.filter((_, j) => j !== i) })}><Trash2 /></Button>
                    </div>
                    {err(`steps.${i}.agent`)}
                  </li>,
                ];
              })}
              {!!f.steps.length && over === f.steps.length && line}
            </ol>
            {!!f.steps.length && <p className="text-caption text-muted-foreground">The last step always waits for you. Its approved output is the pipeline&apos;s result.</p>}
            {err("steps")}
          </div>
        </CardContent>
      </Card>

      {err("form")}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{pipeline ? "Save new version" : "Create pipeline"}</Button>
        <Button type="button" variant="outline" onClick={() => (dirty ? setLeave(true) : router.push(done))}>Cancel</Button>
        {dirty && <span role="status" className="text-body text-muted-foreground">Unsaved changes</span>}
      </div>

      <AlertDialog open={leave} onOpenChange={setLeave}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Leave without saving?</AlertDialogTitle><AlertDialogDescription>Your changes to this pipeline will be lost.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep editing</AlertDialogCancel><AlertDialogAction onClick={() => router.push(done)}>Leave</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

export function PipelineEdit({ id }: { id: string }) {
  const { data: p, error, reload } = useApi<Pipeline>(`/pipelines/${id}`);
  if (error?.status === 404) return <NotFoundCard />;
  if (error) return <LoadError what="pipeline" error={error} reload={reload} />;
  if (!p) return <PageSkeleton variant="detail" />;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/pipelines" title={<>Edit {p.steps ? "" : "a copy of "}{p.title ?? p.name}</>} />
      {p.steps ? <PipelineEditor pipeline={p} /> : (
        <>
          <p className="rounded-lg bg-muted px-4 py-2 text-body">
            This pipeline is built in, so your changes are saved as a new pipeline and the original stays as it is.
            {p.name === "product.idea_to_tickets" && " The copy stops at the approved ticket plan: only the original creates the tasks in ClickUp."}
          </p>
          <PipelineEditor copy={copyOf(p)} />
        </>
      )}
    </div>
  );
}
