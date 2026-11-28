"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { memoryScopes, providerList, tools, workspaceList, type AgentForm } from "@/lib/mock-agent-config";

type Errors = Partial<Record<keyof AgentForm, string>>;
const MAX_INSTRUCTIONS = 8000;
const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";

// Mock of the API's validation. The real errors come back from the API and are shown the same way.
function validate(f: AgentForm, otherNames: string[]): Errors {
  const e: Errors = {};
  if (!f.name.trim()) e.name = "Name is required.";
  else if (otherNames.some((n) => n.toLowerCase() === f.name.trim().toLowerCase())) e.name = "An agent with this name already exists.";
  if (!f.purpose.trim()) e.purpose = "Say in a sentence what this agent is for.";
  if (!f.model.trim()) e.model = "Model is required.";
  const t = Number(f.temperature);
  if (f.temperature === "" || Number.isNaN(t) || t < 0 || t > 2) e.temperature = "Enter a number from 0 to 2.";
  const m = Number(f.maxOutput);
  if (!Number.isInteger(m) || m < 1) e.maxOutput = "Enter a whole number above 0.";
  if (!f.instructions.trim()) e.instructions = "Instructions are required.";
  else if (f.instructions.length > MAX_INSTRUCTIONS) e.instructions = `Keep instructions under ${MAX_INSTRUCTIONS} characters.`;
  const external = tools.filter((x) => x.external && f.tools.includes(x.id));
  if (external.length && !f.externalWrites) e.tools = `${external.map((x) => x.label).join(" and ")} need external writes turned on under Permissions.`;
  try { JSON.parse(f.providerOptions || "{}"); } catch { e.providerOptions = "Provider options must be valid JSON."; }
  return e;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card><CardHeader><CardTitle className="text-xl">{title}</CardTitle></CardHeader><CardContent className="flex flex-col gap-4">{children}</CardContent></Card>
  );
}

export function AgentEditor({ initial, isNew, enabled: enabled0, otherNames }: { initial: AgentForm; isNew: boolean; enabled: boolean; otherNames: string[] }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [enabled, setEnabled] = useState(enabled0);
  const [leave, setLeave] = useState(false);
  const [disableAsk, setDisableAsk] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);

  // Warn on tab close or reload. In-app links in the sidebar are not guarded yet.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const set = <K extends keyof AgentForm>(k: K, v: AgentForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const err = (k: keyof AgentForm) => errors[k] && <p id={`${k}-e`} role="alert" className="text-sm text-destructive">{errors[k]}</p>;
  const aria = (k: keyof AgentForm) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${k}-e` : undefined });
  const row = "flex flex-col gap-1.5";
  const label = "text-sm font-medium";

  function save(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate(f, otherNames);
    setErrors(errs); // on failure the form keeps everything typed
    if (!Object.keys(errs).length) router.push("/agents"); // real app: POST or PATCH /agents; changes apply to new runs only
  }
  const back = () => (dirty ? setLeave(true) : router.push("/agents"));

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      <p className="rounded-lg bg-muted px-3 py-2 text-sm">Changes apply to new runs only. Past runs keep the settings they used.</p>

      <Section title="Identity">
        <div className={row}><label htmlFor="name" className={label}>Name</label>
          <Input id="name" value={f.name} onChange={(e) => set("name", e.target.value)} {...aria("name")} />{err("name")}</div>
        <div className={row}><label htmlFor="purpose" className={label}>Purpose</label>
          <Input id="purpose" value={f.purpose} onChange={(e) => set("purpose", e.target.value)} {...aria("purpose")} />{err("purpose")}</div>
        <div className={row}><label htmlFor="workspace" className={label}>Workspace</label>
          <select id="workspace" className={selectCls} value={f.workspace} onChange={(e) => set("workspace", e.target.value)}>{workspaceList.map((w) => <option key={w}>{w}</option>)}</select></div>
      </Section>

      <Section title="Model">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className={row}><label htmlFor="provider" className={label}>Provider</label>
            <select id="provider" className={selectCls} value={f.provider} onChange={(e) => set("provider", e.target.value)}>{providerList.map((p) => <option key={p}>{p}</option>)}</select></div>
          <div className={row}><label htmlFor="model" className={label}>Model</label>
            <Input id="model" value={f.model} onChange={(e) => set("model", e.target.value)} {...aria("model")} />{err("model")}</div>
          <div className={row}><label htmlFor="temperature" className={label}>Temperature</label>
            <Input id="temperature" inputMode="decimal" value={f.temperature} onChange={(e) => set("temperature", e.target.value)} {...aria("temperature")} />
            <p className="text-xs text-muted-foreground">Lower is steadier, higher is more varied.</p>{err("temperature")}</div>
          <div className={row}><label htmlFor="maxOutput" className={label}>Output limit (tokens)</label>
            <Input id="maxOutput" inputMode="numeric" value={f.maxOutput} onChange={(e) => set("maxOutput", e.target.value)} {...aria("maxOutput")} />{err("maxOutput")}</div>
        </div>
      </Section>

      <Section title="Instructions">
        <div className={row}><label htmlFor="instructions" className={label}>What the agent should do</label>
          <Textarea id="instructions" rows={8} value={f.instructions} onChange={(e) => set("instructions", e.target.value)} {...aria("instructions")} />
          <div className="flex justify-between text-xs text-muted-foreground"><span>{err("instructions")}</span><span>{f.instructions.length} / {MAX_INSTRUCTIONS}</span></div></div>
      </Section>

      <Section title="Tools">
        <fieldset className="flex flex-col gap-3" aria-describedby={errors.tools ? "tools-e" : undefined}>
          <legend className="sr-only">Tools this agent may use</legend>
          {tools.map((t) => (
            <label key={t.id} className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 size-4 accent-primary" checked={f.tools.includes(t.id)}
                onChange={(e) => set("tools", e.target.checked ? [...f.tools, t.id] : f.tools.filter((x) => x !== t.id))} />
              <span><span className="font-medium">{t.label}</span>{t.external && <Badge className="ml-2 bg-accent text-accent-foreground">Writes outside the app</Badge>}
                <span className="block text-sm text-muted-foreground">{t.effect}</span></span>
            </label>
          ))}
          {err("tools")}
        </fieldset>
      </Section>

      <Section title="Memory">
        <div className={row}><label htmlFor="memoryScope" className={label}>Memory scope</label>
          <select id="memoryScope" className={selectCls} value={f.memoryScope} onChange={(e) => set("memoryScope", e.target.value)}>{memoryScopes.map((m) => <option key={m}>{m}</option>)}</select>
          <p className="text-xs text-muted-foreground">Memories from other workspaces are never used.</p></div>
      </Section>

      <Section title="Permissions">
        {([["externalWrites", "Allow external writes", "Lets this agent create or change things outside the app, always after your approval."], ["network", "Allow network access", "Lets this agent reach the internet."]] as const).map(([k, t, d]) => (
          <label key={k} className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-4 accent-primary" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
            <span><span className="font-medium">{t}</span><span className="block text-sm text-muted-foreground">{d}</span></span>
          </label>
        ))}
      </Section>

      <Section title="Output">
        <div className={row}><label htmlFor="outputSchema" className={label}>What the agent returns</label>
          <Textarea id="outputSchema" rows={3} value={f.outputSchema} onChange={(e) => set("outputSchema", e.target.value)} />
          <p className="text-xs text-muted-foreground">Described in plain words. The system turns it into a schema.</p></div>
      </Section>

      <Section title="Advanced">
        <div className={row}><label htmlFor="providerOptions" className={label}>Provider options (JSON)</label>
          <Textarea id="providerOptions" rows={3} className="font-mono text-xs" value={f.providerOptions} onChange={(e) => set("providerOptions", e.target.value)} {...aria("providerOptions")} />{err("providerOptions")}</div>
      </Section>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit">{isNew ? "Create agent" : "Save"}</Button>
        <Button type="button" variant="outline" onClick={back}>Cancel</Button>
        {!isNew && (
          <Button type="button" variant="outline" className="ml-auto border-destructive text-destructive" onClick={() => (enabled ? setDisableAsk(true) : setEnabled(true))}>
            {enabled ? "Disable agent" : "Enable agent"}
          </Button>
        )}
        {dirty && <span role="status" className="text-sm text-muted-foreground">Unsaved changes</span>}
      </div>

      <AlertDialog open={leave} onOpenChange={setLeave}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Leave without saving?</AlertDialogTitle><AlertDialogDescription>Your changes to this agent will be lost.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep editing</AlertDialogCancel><AlertDialogAction onClick={() => router.push("/agents")}>Leave</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={disableAsk} onOpenChange={setDisableAsk}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Disable this agent?</AlertDialogTitle><AlertDialogDescription>New runs will skip it. Runs already in progress keep using it.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep enabled</AlertDialogCancel><AlertDialogAction onClick={() => { setEnabled(false); setDisableAsk(false); }}>Disable</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
