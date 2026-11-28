"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { workspaces } from "@/lib/mock-memory";
import { approvalPolicy, integrations, providers } from "@/lib/mock-settings";

const STEPS = ["Providers", "Budgets", "Brand", "Approvals", "Ready"] as const;
const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [capSet, setCapSet] = useState(false);
  const [budget, setBudget] = useState({ def: "1", max: "5" });
  const [budgetErr, setBudgetErr] = useState("");
  const [brand, setBrand] = useState({ workspace: workspaces[0], text: "" });
  const heading = useRef<HTMLHeadingElement>(null);

  // Move focus to the step heading so keyboard and screen reader users land in the right place.
  useEffect(() => { heading.current?.focus(); }, [step]);

  const hasKey = providers.some((p) => p.keySet);
  const providersReady = hasKey && capSet;
  const warnings = integrations.filter((i) => i.health !== "Healthy");

  function next() {
    if (step === 1) {
      const d = Number(budget.def), m = Number(budget.max);
      if (!(m > 0) || !(d > 0)) return setBudgetErr("Enter amounts above $0.");
      if (d > m) return setBudgetErr("The default can't be higher than the maximum.");
      setBudgetErr(""); // real app: PUT /settings/budgets
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  const canContinue = step !== 0 || providersReady;

  const row = "flex flex-col gap-1.5";
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 p-4 py-8">
      <div className="flex items-center gap-3">
        <Layers className="size-8 text-primary" />
        <div className="leading-tight"><div className="text-xl font-semibold">Set up AI Studio</div><div className="text-sm text-muted-foreground">A few minutes. You can change everything later in Settings.</div></div>
      </div>

      <div>
        <div className="mb-2 flex justify-between text-sm"><span>Step {step + 1} of {STEPS.length}: {STEPS[step]}</span></div>
        <div role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} aria-label="Setup progress" className="h-1.5 rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </div>

      <Card><CardContent className="flex flex-col gap-4">
        {step === 0 && (
          <>
            <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">Connect a model provider</h1>
            <p className="text-muted-foreground">Agents need at least one provider. Keys are read from the server&apos;s <code>.env</code> file and are never shown here.</p>
            <ul>
              {providers.map((p) => (
                <li key={p.name} className="flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
                  <span className="flex-1 font-medium">{p.name}</span>
                  <Badge className={p.keySet ? "bg-secondary text-secondary-foreground" : "bg-destructive/15 text-destructive"}>{p.keySet ? "Key is set" : "No key yet"}</Badge>
                </li>
              ))}
            </ul>
            {!hasKey && <p role="alert" className="text-sm text-destructive">No provider has a key yet. Add one to the server&apos;s .env file and reload this page.</p>}
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 size-4 accent-primary" checked={capSet} onChange={(e) => setCapSet(e.target.checked)} />
              <span><span className="font-medium">I&apos;ve set a monthly spend cap in each provider&apos;s console</span>
                <span className="block text-sm text-muted-foreground">The per-run budget is a second line of defence, not the first.</span></span>
            </label>
          </>
        )}

        {step === 1 && (
          <>
            <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">Set run budgets</h1>
            <p className="text-muted-foreground">A run stops when it reaches its budget. These are the defaults for every new run.</p>
            <div className="flex flex-wrap gap-4">
              {([["def", "Default per run (USD)"], ["max", "Maximum per run (USD)"]] as const).map(([k, label]) => (
                <div key={k} className={row}>
                  <label htmlFor={`ob-${k}`} className="text-sm font-medium">{label}</label>
                  <Input id={`ob-${k}`} type="number" step="0.1" min="0" className="w-44" value={budget[k]} aria-invalid={!!budgetErr} aria-describedby={budgetErr ? "ob-budget-e" : undefined}
                    onChange={(e) => { setBudget({ ...budget, [k]: e.target.value }); setBudgetErr(""); }} />
                </div>
              ))}
            </div>
            {budgetErr && <p id="ob-budget-e" role="alert" className="text-sm text-destructive">{budgetErr}</p>}
          </>
        )}

        {step === 2 && (
          <>
            <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">Tell it about your brand</h1>
            <p className="text-muted-foreground">One or two lines on voice and tone. Agents follow this in every workspace you pick. You can skip this and add more in Memory.</p>
            <div className={row}><label htmlFor="ob-ws" className="text-sm font-medium">Workspace</label>
              <select id="ob-ws" className={selectCls} value={brand.workspace} onChange={(e) => setBrand({ ...brand, workspace: e.target.value })}>{workspaces.map((w) => <option key={w}>{w}</option>)}</select></div>
            <div className={row}><label htmlFor="ob-brand" className="text-sm font-medium">Voice and tone</label>
              <Textarea id="ob-brand" rows={3} placeholder="For example: calm and practical, short sentences, no hype words." value={brand.text} onChange={(e) => setBrand({ ...brand, text: e.target.value })} /></div>
          </>
        )}

        {step === 3 && (
          <>
            <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">Review approvals</h1>
            <p className="text-muted-foreground">These steps wait for your decision before they run. Keep the defaults unless you know why you&apos;d change them.</p>
            <ul>
              {approvalPolicy.map((p) => (
                <li key={p.id} className="flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
                  <div className="flex-1"><div className="font-medium">{p.label}</div><div className="text-sm text-muted-foreground">{p.reason}</div></div>
                  <Badge className={p.on ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground"}>{p.on ? "Ask me" : "Automatic"}</Badge>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">Change these any time in <Link href="/settings" className="underline">Settings</Link>.</p>
          </>
        )}

        {step === 4 && (
          <>
            <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">You&apos;re ready</h1>
            <ul className="flex flex-col gap-2 text-sm">
              <li className="flex items-center gap-2"><Check className="size-4 text-primary" /> Providers connected, spend caps confirmed</li>
              <li className="flex items-center gap-2"><Check className="size-4 text-primary" /> Runs stop at ${budget.def} by default, up to ${budget.max}</li>
              <li className="flex items-center gap-2"><Check className="size-4 text-primary" /> {brand.text.trim() ? `Brand voice saved for ${brand.workspace}` : "Brand voice skipped. Add it later in Memory."}</li>
              <li className="flex items-center gap-2"><Check className="size-4 text-primary" /> Approvals reviewed</li>
            </ul>
            {warnings.length > 0 && (
              <div className="rounded-lg bg-muted p-3 text-sm">
                <div className="font-medium">Set up later in Settings</div>
                <ul className="text-muted-foreground">{warnings.map((w) => <li key={w.name}>{w.name}: {w.health}</li>)}</ul>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button nativeButton={false} render={<Link href="/pipelines" />}>Start your first run</Button>
              <Button variant="outline" nativeButton={false} render={<Link href="/" />}>Go to the dashboard</Button>
            </div>
          </>
        )}
      </CardContent></Card>

      {step < STEPS.length - 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}><ArrowLeft /> Back</Button>}
          {step === 2 && <Button variant="ghost" onClick={next}>Skip for now</Button>}
          <Button className="ml-auto" onClick={next} disabled={!canContinue}>Continue</Button>
        </div>
      )}
      {step === 0 && !providersReady && <p className="-mt-3 text-sm text-muted-foreground">To continue: at least one provider with a key, and the spend cap confirmed.</p>}
    </main>
  );
}
