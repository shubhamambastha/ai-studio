"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Layers, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ApprovalPolicies, Budgets, ProviderKeys } from "@/components/server-rules";
import { api, describe } from "@/lib/api";
import { healthLabel, type Integration } from "@/lib/integrations";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";

const STEPS = ["Providers", "Brand", "Rules", "Ready"] as const;
const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [capSet, setCapSet] = useState(false);
  const workspaces = useWorkspaces();
  const [picked, setPicked] = useState("");
  const ws = workspaces.data?.find((w) => w.id === picked) ?? workspaces.data?.[0];
  const [text, setText] = useState("");
  const [savedFor, setSavedFor] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const later = (useApi<Integration[]>("/integrations").data ?? []).filter((i) => i.health !== "healthy");
  const heading = useRef<HTMLHeadingElement>(null);

  // Move focus to the step heading so keyboard and screen reader users land in the right place.
  useEffect(() => { heading.current?.focus(); }, [step]);

  // Leaving the brand step saves what was typed as a brand memory. If that fails, stay here and keep the text.
  async function next() {
    setFailure("");
    if (step === 1 && text.trim()) {
      if (!ws) return setFailure("The workspaces haven't loaded, so this can't be saved. Reload the page, or skip this step.");
      setBusy(true);
      try {
        await api("/memories", { method: "POST", body: { workspaceId: ws.id, kind: "brand", content: text.trim() } });
        setSavedFor((xs) => [...new Set([...xs, ws.title])]);
        setText(""); // coming back to this step must not save it twice
      } catch (e) {
        return setFailure(describe(e));
      } finally {
        setBusy(false);
      }
    }
    setStep((s) => s + 1);
  }
  const go = (s: number) => { setFailure(""); setStep(s); };

  const row = "flex flex-col gap-2";
  const h1 = (title: string) => <h1 ref={heading} tabIndex={-1} className="text-title outline-none">{title}</h1>;
  const done = (children: React.ReactNode) => <li className="flex items-center gap-2"><Check className="size-4 text-primary" /> {children}</li>;
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-8 p-(--screen-margin)">
      <div className="flex items-center gap-2">
        <Layers className="size-8 shrink-0 text-primary" />
        <div><div className="text-body font-semibold">Set up AI Studio</div><div className="text-body text-muted-foreground">A few minutes, and you can come back to any of it later.</div></div>
      </div>

      <div>
        <div className="mb-2 flex justify-between text-body"><span>Step {step + 1} of {STEPS.length}: {STEPS[step]}</span></div>
        <div role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} aria-label="Setup progress" className="h-1.5 rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </div>

      <Card glow="blue"><CardContent className="flex flex-col gap-4">
        {step === 0 && (
          <>
            {h1("Connect a model provider")}
            <p className="text-muted-foreground">Agents need at least one provider key. After adding one to <code>.env</code>, restart the server and reload this page.</p>
            <div><ProviderKeys /></div>
            <label className="tap flex items-start gap-2">
              <input type="checkbox" className="mt-1 size-4 accent-primary" checked={capSet} onChange={(e) => setCapSet(e.target.checked)} />
              <span><span className="font-semibold">I&apos;ve set a monthly spend cap in each provider&apos;s console</span>
                <span className="block text-body text-muted-foreground">The per-run budget is a second line of defence, not the first.</span></span>
            </label>
          </>
        )}

        {step === 1 && (
          <>
            {h1("Tell it about your brand")}
            <p className="text-muted-foreground">One or two lines on voice and tone, saved as a brand memory for the workspace you pick. You can skip this and add more in Memory.</p>
            {savedFor.length > 0 && <p role="status" className="text-body">Saved for {savedFor.join(" and ")}. Anything you type now is added as another note.</p>}
            <div className={row}><label htmlFor="ob-ws" className="text-body font-semibold">Workspace</label>
              <select id="ob-ws" className={selectCls} value={ws?.id ?? ""} onChange={(e) => setPicked(e.target.value)}>
                {workspaces.data?.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
              </select>
              {workspaces.error && <p role="alert" className="text-body text-destructive">Couldn&apos;t load the workspaces. {describe(workspaces.error)}</p>}</div>
            <div className={row}><label htmlFor="ob-brand" className="text-body font-semibold">Voice and tone</label>
              <Textarea id="ob-brand" rows={3} maxLength={5000} placeholder="For example: calm and practical, short sentences, no hype words." value={text} onChange={(e) => setText(e.target.value)} /></div>
            {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}
          </>
        )}

        {step === 2 && (
          <>
            {h1("Know the rules it runs by")}
            <h2 className="font-semibold">What waits for your approval</h2>
            <div><ApprovalPolicies /></div>
            <h2 className="font-semibold">What a run may spend</h2>
            <div><Budgets /></div>
          </>
        )}

        {step === 3 && (
          <>
            {h1("You're ready")}
            <ul className="flex flex-col gap-2 text-body">
              {done("Provider spend caps confirmed")}
              {done(savedFor.length ? `Brand voice saved for ${savedFor.join(" and ")}` : "Brand voice skipped. Add it later in Memory.")}
              {done("Approval and budget rules reviewed")}
            </ul>
            {later.length > 0 && (
              <div className="rounded-lg bg-muted p-4 text-body">
                <div className="font-semibold">Check in <Link href="/settings" className="underline">Settings</Link></div>
                <ul className="text-muted-foreground">{later.map((i) => <li key={i.id}>{i.name}: {healthLabel[i.health]}</li>)}</ul>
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
          {step > 0 && <Button variant="outline" onClick={() => go(step - 1)}><ArrowLeft /> Back</Button>}
          {step === 1 && <Button variant="ghost" onClick={() => go(2)}>Skip for now</Button>}
          <Button className="ml-auto" onClick={() => void next()} disabled={busy || (step === 0 && !capSet)}>{busy && <Loader2 className="animate-spin" />}Continue</Button>
        </div>
      )}
      {step === 0 && !capSet && <p className="-mt-4 text-body text-muted-foreground">To continue, confirm the spend cap.</p>}
    </main>
  );
}
