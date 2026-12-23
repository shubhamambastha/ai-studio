"use client";

import { Badge } from "@/components/ui/badge";
import { LoadError, Loading } from "@/components/load-state";
import type { ModelStatusData } from "@/components/model-status";
import { useApi } from "@/lib/use-api";

// What Settings and the setup guide both say about the server. Only the OpenRouter key has a route (GET /models). The
// approval and budget rules are the documented defaults, and are labelled as defaults because no route reports the real ones.
const row = "flex flex-wrap items-center gap-3 border-t py-3 first:border-t-0 first:pt-0";
const good = "bg-secondary text-secondary-foreground";

export function ProviderKeys() {
  const { data, error, loading, reload } = useApi<ModelStatusData>("/models");
  if (loading) return <Loading what="providers" className="h-16" />;
  if (error) return <LoadError what="providers" error={error} reload={reload} />;
  return (
    <>
      <ul>
        <li className={row}>
          <span className="flex-1"><span className="font-medium">OpenRouter</span>
            <span className="block text-sm text-muted-foreground">{data?.active ? `Every agent uses ${data.active}` : "Each agent uses its own model"}{data?.last ? `. Last used: ${data.last.model}` : ""}</span></span>
          <Badge className={data?.configured ? good : "bg-destructive/15 text-destructive"}>{data?.configured ? "Key is set" : "No key set"}</Badge>
        </li>
        <li className={row}>
          <span className="flex-1"><span className="font-medium">Anthropic, OpenAI, Google Gemini</span>
            <span className="block text-sm text-muted-foreground">The server doesn&apos;t report these keys here. It checks the key when you give an agent one of these providers.</span></span>
          <Badge className="bg-muted text-muted-foreground">Not reported</Badge>
        </li>
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">Keys live in the server&apos;s <code>.env</code> file and are never shown here.</p>
    </>
  );
}

// db/migrations/006_external_actions.sql seeds these (docs/security.md, Approvals).
const approvals = [
  { label: "Create ClickUp tasks", reason: "Creates visible work in your tracker.", ask: true },
  { label: "Upload to Drive", reason: "Writes to your Drive.", ask: true },
  { label: "Delete footage", reason: "Removes source material.", ask: true },
  { label: "Publish to social media", reason: "Reaches an audience.", ask: true },
  { label: "Send you a notification", reason: "A message to you only.", ask: false },
];

export function ApprovalDefaults() {
  return (
    <>
      <ul>
        {approvals.map((p) => (
          <li key={p.label} className={row}>
            <div className="flex-1"><div className="font-medium">{p.label}</div><div className="text-sm text-muted-foreground">{p.reason}</div></div>
            <Badge className={p.ask ? good : "bg-muted text-muted-foreground"}>{p.ask ? "Asks you" : "Automatic"}</Badge>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">These are the server&apos;s defaults. They can&apos;t be read or changed from the app yet. Picks and reviews inside a pipeline always wait for you.</p>
    </>
  );
}

export function BudgetDefaults() {
  return (
    <>
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        <div><dt className="text-sm text-muted-foreground">Default per run</dt><dd className="text-2xl font-semibold">$2.00</dd></div>
        <div><dt className="text-sm text-muted-foreground">Maximum per run</dt><dd className="text-2xl font-semibold">$10.00</dd></div>
      </dl>
      <p className="mt-3 text-sm text-muted-foreground">These are the server&apos;s defaults. Your <code>.env</code> file can set others with <code>DEFAULT_RUN_BUDGET_USD</code> and <code>MAX_RUN_BUDGET_USD</code>. You can also give each run its own budget when you start it.</p>
    </>
  );
}
