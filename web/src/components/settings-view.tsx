"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { approvalPolicy, integrations, notifyEvents, providers, testConnection, type TestResult } from "@/lib/mock-settings";

const ok = "bg-secondary text-secondary-foreground";
const bad = "bg-destructive/15 text-destructive";

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={onChange}
      className={cn("relative h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-ring", checked ? "border-primary bg-primary" : "border-input bg-muted")}>
      <span className={cn("absolute top-0.5 size-4.5 rounded-full bg-white shadow transition-all", checked ? "left-5.5" : "left-0.5")} />
    </button>
  );
}

// "Test connection" with its result shown beside it. The result is announced politely and stays until the next test.
function useTests() {
  const [results, setResults] = useState<Record<string, TestResult | "busy">>({});
  async function run(kind: "provider" | "integration", name: string) {
    const key = `${kind}:${name}`;
    setResults((r) => ({ ...r, [key]: "busy" }));
    const res = await testConnection(kind, name);
    setResults((r) => ({ ...r, [key]: res }));
  }
  return { results, run };
}

function TestControl({ kind, name, tests }: { kind: "provider" | "integration"; name: string; tests: ReturnType<typeof useTests> }) {
  const r = tests.results[`${kind}:${name}`];
  return (
    <>
      <Button variant="outline" size="sm" disabled={r === "busy"} onClick={() => void tests.run(kind, name)}>
        {r === "busy" ? <Loader2 className="animate-spin" /> : null}Test connection
      </Button>
      <span role="status" className={cn("basis-full text-sm empty:basis-0", r && r !== "busy" && !r.ok ? "text-destructive" : "text-muted-foreground")}>
        {r === "busy" ? "Testing…" : r?.message}
      </span>
    </>
  );
}

const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section aria-labelledby={id}>
    <Card><CardHeader><CardTitle id={id} className="text-xl">{title}</CardTitle></CardHeader><CardContent>{children}</CardContent></Card>
  </section>
);

export function SettingsView() {
  const [policy, setPolicy] = useState(approvalPolicy);
  const [confirmOff, setConfirmOff] = useState<string | null>(null);
  const [dlg, setDlg] = useState(false); // kept separate so the title stays during the close animation
  const [notify, setNotify] = useState(notifyEvents);
  const tests = useTests();
  const [budget, setBudget] = useState({ def: "1", max: "5", month: "50" });
  const [errors, setErrors] = useState<{ def?: string; max?: string; month?: string }>({});
  const [saved, setSaved] = useState(false);

  const flip = (id: string) => setPolicy((xs) => xs.map((p) => (p.id === id ? { ...p, on: !p.on } : p)));
  const target = policy.find((p) => p.id === confirmOff);

  function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    const d = Number(budget.def), m = Number(budget.max);
    const errs: typeof errors = {};
    if (!(m > 0)) errs.max = "Enter a maximum above $0.";
    if (!(d > 0)) errs.def = "Enter a default above $0.";
    else if (m > 0 && d > m) errs.def = "The default can't be higher than the maximum.";
    const mo = Number(budget.month);
    if (!(mo > 0)) errs.month = "Enter a monthly limit above $0.";
    else if (m > 0 && mo < m) errs.month = "The monthly limit can't be lower than the per-run maximum.";
    setErrors(errs); setSaved(!Object.keys(errs).length); // real app: PUT /settings/budgets
  }

  return (
    <div className="flex flex-col gap-6">
      <Section id="providers" title="Providers">
        <ul>
          {providers.map((p) => (
            <li key={p.name} className="flex flex-wrap items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
              <span className="flex-1 font-medium">{p.name}</span>
              <span className="text-sm text-muted-foreground">{p.keySet ? "Key is set" : "No key set"}</span>
              <Badge className={p.keySet ? ok : bad}>{p.status}</Badge>
              <TestControl kind="provider" name={p.name} tests={tests} />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">Keys are stored on the server and never shown here.</p>
      </Section>

      <Section id="approval-policy" title="Approval policy">
        <ul>
          {policy.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
              <div className="flex-1"><div className="font-medium">{p.label}</div><div className="text-sm text-muted-foreground">{p.reason}</div></div>
              <span className="text-sm text-muted-foreground">{p.on ? "Ask me" : "Automatic"}</span>
              <Switch checked={p.on} label={`Require approval: ${p.label}`} onChange={() => (p.on ? (setConfirmOff(p.id), setDlg(true)) : flip(p.id))} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="budgets" title="Budgets">
        <form onSubmit={saveBudget} noValidate className="flex flex-wrap items-start gap-4">
          {([["def", "Default per run (USD)"], ["max", "Maximum per run (USD)"], ["month", "Monthly limit (USD)"]] as const).map(([k, label]) => (
            <div key={k} className="flex flex-col gap-1.5">
              <label htmlFor={`b-${k}`} className="text-sm font-medium">{label}</label>
              <Input id={`b-${k}`} type="number" step="0.1" min="0" className="w-44" value={budget[k]} aria-invalid={!!errors[k]} aria-describedby={errors[k] ? `b-${k}-e` : undefined}
                onChange={(e) => { setBudget({ ...budget, [k]: e.target.value }); setSaved(false); }} />
              {errors[k] && <p id={`b-${k}-e`} role="alert" className="max-w-44 text-sm text-destructive">{errors[k]}</p>}
            </div>
          ))}
          <Button type="submit" className="mt-6">Save budgets</Button>
          {saved && <p role="status" className="mt-7 text-sm text-muted-foreground">Saved.</p>}
        </form>
      </Section>

      <Section id="notifications" title="Notifications">
        <fieldset>
          <legend className="sr-only">Events that send a message</legend>
          <ul>
            {notify.map((n) => (
              <li key={n.id} className="flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
                <span className="flex-1">{n.label}</span>
                <Switch checked={n.on} label={`Notify: ${n.label}`} onChange={() => setNotify((xs) => xs.map((x) => (x.id === n.id ? { ...x, on: !x.on } : x)))} />
              </li>
            ))}
          </ul>
        </fieldset>
      </Section>

      <Section id="integrations" title="Integrations">
        <ul>
          {integrations.map((i) => (
            <li key={i.name} className="flex flex-wrap items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
              <span className="flex-1 font-medium">{i.name}</span>
              <Badge className={i.health === "Healthy" ? ok : bad}>{i.health}</Badge>
              {i.reauth && <Button variant="outline" size="sm">Reauthorise</Button>}
              <TestControl kind="integration" name={i.name} tests={tests} />
            </li>
          ))}
        </ul>
      </Section>

      <AlertDialog open={dlg} onOpenChange={setDlg}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn off approval for “{target?.label}”?</AlertDialogTitle>
            <AlertDialogDescription>This will run automatically without asking you. {target?.reason}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep asking me</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (confirmOff) flip(confirmOff); setDlg(false); }}>Turn off</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
