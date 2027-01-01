"use client";

import { Badge } from "@/components/ui/badge";
import { LoadError, Loading } from "@/components/load-state";
import { usd, type ModelStatusData } from "@/components/model-status";
import { providers as providerName, type Provider } from "@/lib/agents";
import { useApi } from "@/lib/use-api";

// What Settings and the setup guide both say about the server, from GET /settings (docs/api.md). Read-only.
type Settings = {
  providers: { id: Provider; configured: boolean }[];
  approvalPolicies: { id: string; actionType: string; requiresApproval: boolean; workspaceTitle: string | null }[];
  budgets: { defaultRunUsd: string; maxRunUsd: string };
};
const row = "flex flex-wrap items-center gap-4 border-t py-4 first:border-t-0 first:pt-0 last:pb-0";
const good = "bg-secondary text-secondary-foreground";

/** GET /settings, with the loading and error states the three sections share. */
function useSettings(what: string) {
  const { data, error, reload } = useApi<Settings>("/settings");
  const fallback = error ? <LoadError what={what} error={error} reload={reload} /> : <Loading what={what} className="h-16" />;
  return { data, fallback };
}

export function ProviderKeys() {
  const { data, fallback } = useSettings("providers");
  const models = useApi<ModelStatusData>("/models").data;
  if (!data) return fallback;
  return (
    <>
      <ul>
        {/* Every seeded agent uses OpenRouter, so it comes first */}
        {[...data.providers].sort((a, b) => Number(b.id === "openrouter") - Number(a.id === "openrouter")).map((p) => (
          <li key={p.id} className={row}>
            <span className="flex-1"><span className="font-semibold">{providerName[p.id]}</span>
              {p.id === "openrouter" && models && (
                <span className="block text-body text-muted-foreground">{models.active ? `Every agent uses ${models.active}` : "Each agent uses its own model"}{models.last ? `. Last used: ${models.last.model}` : ""}</span>
              )}</span>
            <Badge className={p.configured ? good : "bg-muted text-muted-foreground"}>{p.configured ? "Key is set" : "No key set"}</Badge>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-body text-muted-foreground">Keys live in the server&apos;s <code>.env</code> file and are never shown here.</p>
    </>
  );
}

// Plain words for the action types in approval_policies. One that isn't here shows its own name.
const actions: Record<string, { label: string; reason: string }> = {
  "clickup.create_tasks": { label: "Create ClickUp tasks", reason: "Creates visible work in your tracker." },
  "drive.upload": { label: "Upload to Drive", reason: "Writes to your Drive." },
  "footage.delete": { label: "Delete footage", reason: "Removes source material." },
  "publish.social": { label: "Publish to social media", reason: "Reaches an audience." },
  notify: { label: "Send you a notification", reason: "A message to you only." },
};

export function ApprovalPolicies() {
  const { data, fallback } = useSettings("approval policy");
  if (!data) return fallback;
  return (
    <>
      {data.approvalPolicies.length ? (
        <ul>
          {data.approvalPolicies.map((p) => (
            <li key={p.id} className={row}>
              <div className="flex-1">
                <div className="font-semibold">{actions[p.actionType]?.label ?? p.actionType}{p.workspaceTitle && ` (${p.workspaceTitle} only)`}</div>
                <div className="text-body text-muted-foreground">{actions[p.actionType]?.reason}</div>
              </div>
              <Badge className={p.requiresApproval ? good : "bg-muted text-muted-foreground"}>{p.requiresApproval ? "Asks you" : "Automatic"}</Badge>
            </li>
          ))}
        </ul>
      ) : <p className="text-body text-muted-foreground">No policies are set, so every external action asks you first.</p>}
      <p className="mt-4 text-body text-muted-foreground">These can&apos;t be changed from the app yet. Picks and reviews inside a pipeline always wait for you.</p>
    </>
  );
}

export function Budgets() {
  const { data, fallback } = useSettings("budgets");
  if (!data) return fallback;
  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-4">
        <div><dt className="text-body text-muted-foreground">Default per run</dt><dd className="text-headline">{usd(Number(data.budgets.defaultRunUsd))}</dd></div>
        <div><dt className="text-body text-muted-foreground">Maximum per run</dt><dd className="text-headline">{usd(Number(data.budgets.maxRunUsd))}</dd></div>
      </dl>
      <p className="mt-4 text-body text-muted-foreground">Set on the server with <code>DEFAULT_RUN_BUDGET_USD</code> and <code>MAX_RUN_BUDGET_USD</code>. You can also give each run its own budget when you start it.</p>
    </>
  );
}
