"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AgentDraft } from "@/components/agent-draft";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { api, ApiError, describe } from "@/lib/api";
import { outputSchemas, providers, tools, type Agent, type Provider } from "@/lib/agents";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";

// The form keeps the API's field names, so an error under `fields.model` lands on the model input.
type Form = {
  workspaceId: string; name: string; purpose: string; provider: Provider; model: string; temperature: string; maxOutputTokens: string;
  systemPrompt: string; allowedTools: string[]; outputSchema: string; externalWrites: boolean; network: boolean; providerOptions: string;
};
type Errors = Partial<Record<keyof Form | "form", string>>;
const MAX_PROMPT = 20_000; // api/src/agents/catalog.ts
const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";

export const blankForm: Form = {
  workspaceId: "", name: "", purpose: "", provider: "openrouter", model: "", temperature: "0.2", maxOutputTokens: "2048",
  systemPrompt: "", allowedTools: [], outputSchema: "", externalWrites: false, network: false, providerOptions: "{}",
};
export const formOf = (a: Agent): Form => ({
  workspaceId: a.workspaceId, name: a.name, purpose: a.purpose, provider: a.provider, model: a.model, temperature: String(a.temperature),
  maxOutputTokens: String(a.maxOutputTokens), systemPrompt: a.systemPrompt, allowedTools: a.allowedTools, outputSchema: a.outputSchema ?? "",
  externalWrites: a.executionPermissions.externalWrites, network: a.executionPermissions.network, providerOptions: JSON.stringify(a.providerOptions, null, 2),
});

function check(f: Form): Errors {
  const e: Errors = {};
  if (!f.workspaceId) e.workspaceId = "Pick a workspace.";
  if (!f.name.trim()) e.name = "Name is required.";
  if (!f.purpose.trim()) e.purpose = "Say in a sentence what this agent is for.";
  if (!f.model.trim()) e.model = "Model is required.";
  const t = Number(f.temperature);
  if (f.temperature === "" || Number.isNaN(t) || t < 0 || t > 1) e.temperature = "Enter a number from 0 to 1.";
  const m = Number(f.maxOutputTokens);
  if (!Number.isInteger(m) || m < 1) e.maxOutputTokens = "Enter a whole number above 0.";
  if (!f.systemPrompt.trim()) e.systemPrompt = "Instructions are required.";
  else if (f.systemPrompt.length > MAX_PROMPT) e.systemPrompt = `Keep instructions under ${MAX_PROMPT} characters.`;
  try {
    const o = JSON.parse(f.providerOptions || "{}");
    if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error();
  } catch { e.providerOptions = "Provider options must be a JSON object."; }
  return e;
}

const bodyOf = (f: Form) => ({
  name: f.name.trim(), purpose: f.purpose.trim(), systemPrompt: f.systemPrompt, provider: f.provider, model: f.model.trim(),
  temperature: Number(f.temperature), maxOutputTokens: Number(f.maxOutputTokens), allowedTools: f.allowedTools,
  outputSchema: f.outputSchema || null, providerOptions: JSON.parse(f.providerOptions || "{}") as Record<string, unknown>,
  executionPermissions: { externalWrites: f.externalWrites, network: f.network },
});

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <Card glow="blue"><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent className="flex flex-col gap-4">{children}</CardContent></Card>;
}

// Create (POST /agents) or edit (PATCH /agents/:id). An edit sends only the fields that changed, because the API checks
// only those: an agent whose provider has lost its key can still be renamed or disabled.
export function AgentEditor({ agentId, initial, enabled: enabled0 = true }: { agentId?: string; initial: Form; enabled?: boolean }) {
  const router = useRouter();
  const workspaces = useWorkspaces().data ?? [];
  const openrouter = useApi<{ models: { model: string }[] }>("/models").data?.models ?? [];
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(enabled0);
  const [leave, setLeave] = useState(false);
  const [disableAsk, setDisableAsk] = useState(false);
  const [filled, setFilled] = useState(initial); // the form as AI last filled it in
  const [drafting, setDrafting] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const done = agentId ? `/agents/${agentId}` : "/agents";

  // Warn on tab close or reload. In-app links in the sidebar are not guarded yet.
  useEffect(() => {
    if (!dirty || busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, busy]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const err = (k: keyof Errors) => errors[k] && <p id={`${k}-e`} role="alert" className="text-body text-destructive">{errors[k]}</p>;
  const aria = (k: keyof Form) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${k}-e` : undefined });
  const row = "flex flex-col gap-2";
  const label = "text-body font-semibold";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs = check(f);
    setErrors(errs); // on failure the form keeps everything typed
    if (Object.keys(errs).length) return;
    const body: Record<string, unknown> = bodyOf(f);
    const before: Record<string, unknown> = bodyOf(initial);
    setBusy(true);
    try {
      const saved = agentId
        ? await api<Agent>(`/agents/${agentId}`, { method: "PATCH", body: Object.fromEntries(Object.entries(body).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k]))) })
        : await api<Agent>("/agents", { method: "POST", body: { workspaceId: f.workspaceId, ...body } });
      router.push(`/agents/${saved.id}`);
    } catch (x) {
      const fields = x instanceof ApiError ? x.fields : {};
      const placed: Errors = Object.fromEntries(Object.entries(fields).filter(([k]) => k in f || k.startsWith("executionPermissions")).map(([k, m]) => [k.split(".")[0], m]));
      if (x instanceof ApiError && x.code === "AGENT_NAME_TAKEN") placed.name = describe(x);
      setErrors(Object.keys(placed).length ? placed : { form: describe(x) });
      setBusy(false);
    }
  }

  async function setOn(on: boolean) {
    setErrors({});
    try {
      await api(`/agents/${agentId}`, { method: "PATCH", body: { enabled: on } });
      setEnabled(on);
    } catch (x) { setErrors({ form: describe(x) }); }
  }

  return (
    <div className="flex flex-col gap-8">
    {!agentId && (
      <AgentDraft workspaces={workspaces} workspaceId={f.workspaceId} onWorkspace={(id) => set("workspaceId", id)} busy={drafting} onBusy={setDrafting}
        hasWork={JSON.stringify({ ...f, workspaceId: "" }) !== JSON.stringify({ ...filled, workspaceId: "" })}
        onDraft={(d) => {
          // Permissions stay off: only the owner turns them on.
          const next = formOf({ ...d, id: "", workspaceId: f.workspaceId, enabled: true, memoryScope: "workspace", providerOptions: {}, executionPermissions: { externalWrites: false, network: false } });
          setF(next); setFilled(next); setErrors({});
        }} />
    )}
    <form onSubmit={save} noValidate inert={drafting} className={`flex flex-col gap-8 ${drafting ? "opacity-50" : ""}`}>
      <p className="rounded-lg bg-muted px-4 py-2 text-body">Changes apply to new runs only. Past runs keep the settings they used.</p>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2 xl:*:last:col-span-2">
      <Section title="Identity">
        <div className={row}><label htmlFor="name" className={label}>Name</label>
          <Input id="name" value={f.name} onChange={(e) => set("name", e.target.value)} {...aria("name")} />{err("name")}</div>
        <div className={row}><label htmlFor="purpose" className={label}>Purpose</label>
          <Input id="purpose" value={f.purpose} onChange={(e) => set("purpose", e.target.value)} {...aria("purpose")} />{err("purpose")}</div>
        <div className={row}><label htmlFor="workspaceId" className={label}>Workspace</label>
          <select id="workspaceId" className={selectCls} value={f.workspaceId} disabled={!!agentId} onChange={(e) => set("workspaceId", e.target.value)} {...aria("workspaceId")}>
            <option value="">Pick a workspace</option>
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
          </select>
          {agentId && <p className="text-caption text-muted-foreground">An agent stays in the workspace it was created in.</p>}{err("workspaceId")}</div>
      </Section>

      <Section title="Model">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className={row}><label htmlFor="provider" className={label}>Provider</label>
            <select id="provider" className={selectCls} value={f.provider} onChange={(e) => set("provider", e.target.value as Provider)} {...aria("provider")}>
              {Object.entries(providers).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>{err("provider")}</div>
          <div className={row}><label htmlFor="model" className={label}>Model</label>
            <Input id="model" list="model-options" value={f.model} onChange={(e) => set("model", e.target.value)} {...aria("model")} />
            <datalist id="model-options">{f.provider === "openrouter" && openrouter.map((m) => <option key={m.model} value={m.model} />)}</datalist>
            <p className="text-caption text-muted-foreground">{f.provider === "openrouter" ? "Pick one of the models in the sidebar's list, or type its ID." : "The model ID as the provider names it. The server checks it against its model list."}</p>
            {err("model")}</div>
          <div className={row}><label htmlFor="temperature" className={label}>Temperature</label>
            <Input id="temperature" inputMode="decimal" value={f.temperature} onChange={(e) => set("temperature", e.target.value)} {...aria("temperature")} />
            <p className="text-caption text-muted-foreground">From 0 to 1. Lower is steadier, higher is more varied.</p>{err("temperature")}</div>
          <div className={row}><label htmlFor="maxOutputTokens" className={label}>Output limit (tokens)</label>
            <Input id="maxOutputTokens" inputMode="numeric" value={f.maxOutputTokens} onChange={(e) => set("maxOutputTokens", e.target.value)} {...aria("maxOutputTokens")} />{err("maxOutputTokens")}</div>
        </div>
      </Section>

      <Section title="Instructions">
        <div className={row}><label htmlFor="systemPrompt" className={label}>What the agent should do</label>
          <Textarea id="systemPrompt" rows={8} className="min-h-48 xl:min-h-96" value={f.systemPrompt} onChange={(e) => set("systemPrompt", e.target.value)} {...aria("systemPrompt")} />
          <div className="flex justify-between text-caption text-muted-foreground"><span>{err("systemPrompt")}</span><span>{f.systemPrompt.length} / {MAX_PROMPT}</span></div></div>
      </Section>

      <Section title="Tools">
        <fieldset className="flex flex-col gap-4" aria-describedby={errors.allowedTools ? "allowedTools-e" : undefined}>
          <legend className="sr-only">Tools this agent may use</legend>
          {tools.map((t) => (
            <label key={t.id} className="tap flex items-start gap-2">
              <input type="checkbox" className="mt-1 size-4 accent-primary" checked={f.allowedTools.includes(t.id)}
                onChange={(e) => set("allowedTools", e.target.checked ? [...f.allowedTools, t.id] : f.allowedTools.filter((x) => x !== t.id))} />
              <span><span className="font-semibold">{t.label}</span>{t.external && <Badge className="ml-2 bg-accent-soft text-accent-soft-foreground">Writes outside the app, after you approve</Badge>}
                <span className="block text-body text-muted-foreground">{t.effect}</span></span>
            </label>
          ))}
          {err("allowedTools")}
        </fieldset>
      </Section>

      <Section title="Memory and permissions">
        <p className="text-body">Memory: this workspace only. Memories from other workspaces are never used.</p>
        {([["externalWrites", "Allow external writes", "Lets this agent create or change things outside the app, always after your approval."], ["network", "Allow network access", "Lets this agent reach the internet."]] as const).map(([k, t, d]) => (
          <label key={k} className="tap flex items-start gap-2">
            <input type="checkbox" className="mt-1 size-4 accent-primary" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
            <span><span className="font-semibold">{t}</span><span className="block text-body text-muted-foreground">{d}</span></span>
          </label>
        ))}
      </Section>

      <Section title="Output">
        <div className={row}><label htmlFor="outputSchema" className={label}>What the agent returns</label>
          <select id="outputSchema" className={selectCls} value={f.outputSchema} onChange={(e) => set("outputSchema", e.target.value)} {...aria("outputSchema")}>
            <option value="">Plain text</option>
            {outputSchemas.map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}
          </select>
          <p className="text-caption text-muted-foreground">A named shape the run checks the answer against.</p>{err("outputSchema")}</div>
      </Section>

      <Section title="Advanced">
        <div className={row}><label htmlFor="providerOptions" className={label}>Provider options (JSON)</label>
          <Textarea id="providerOptions" rows={3} className="text-caption" value={f.providerOptions} onChange={(e) => set("providerOptions", e.target.value)} {...aria("providerOptions")} />{err("providerOptions")}</div>
      </Section>
      </div>

      {err("form")}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{agentId ? "Save" : "Create agent"}</Button>
        <Button type="button" variant="outline" onClick={() => (dirty ? setLeave(true) : router.push(done))}>Cancel</Button>
        {agentId && (
          <Button type="button" variant="outline" className="ml-auto border-destructive text-destructive" onClick={() => (enabled ? setDisableAsk(true) : void setOn(true))}>
            {enabled ? "Disable agent" : "Enable agent"}
          </Button>
        )}
        {dirty && <span role="status" className="text-body text-muted-foreground">Unsaved changes</span>}
      </div>

      <AlertDialog open={leave} onOpenChange={setLeave}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Leave without saving?</AlertDialogTitle><AlertDialogDescription>Your changes to this agent will be lost.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep editing</AlertDialogCancel><AlertDialogAction onClick={() => router.push(done)}>Leave</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={disableAsk} onOpenChange={setDisableAsk}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Disable this agent?</AlertDialogTitle><AlertDialogDescription>New runs will skip it. Runs already in progress keep using it.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep enabled</AlertDialogCancel><AlertDialogAction onClick={() => { setDisableAsk(false); void setOn(false); }}>Disable</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
    </div>
  );
}
