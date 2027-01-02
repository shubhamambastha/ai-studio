"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { api, describe } from "@/lib/api";

type Sums = { calls: number; inputTokens: number; outputTokens: number; costUsd: number };
type ModelEntry = { model: string; inputPerMTok: number; outputPerMTok: number };
export type ModelStatusData = {
  active: string | null; // the model every agent uses; null: each agent's own
  configured: boolean; // OPENROUTER_API_KEY is set
  last: { model: string; at: string } | null;
  today: Sums;
  month: Sums;
  models: ModelEntry[];
};

// Under a cent, show enough digits that a cheap call is not $0.00.
export const usd = (n: number) => `$${n > 0 && n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`;
export const tokens = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export const modelCalls = (n: number) => `${n} model ${n === 1 ? "call" : "calls"}`;

// Bottom of the sidebar: the model agents use (pick one for all of them), and what model calls have cost today and this month.
export function ModelStatus() {
  const [data, setData] = useState<ModelStatusData>();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const load = useCallback(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return api<ModelStatusData>(`/models?tz=${encodeURIComponent(tz)}`).then(setData, () => {});
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  if (!data) return null;

  async function choose(model: string) {
    setState({ busy: true });
    try {
      await api("/models/active", { method: "PUT", body: { model: model || null } });
      await load();
      setState({});
    } catch (e) {
      setState({ error: describe(e) });
    }
  }

  const picked = data.models.find((m) => m.model === data.active);
  const sums = (s: Sums) => `${usd(s.costUsd)} · ${tokens(s.inputTokens + s.outputTokens)} tokens`;
  return (
    <Card glow="blue" className="mb-2 gap-2 p-4 text-caption">
      <label htmlFor="active-model" className="text-body font-semibold">Model</label>
      <select id="active-model" value={data.active ?? ""} disabled={state.busy} onChange={(e) => void choose(e.target.value)}
        className="h-11 w-full rounded-md border border-sidebar-border bg-sidebar px-2 text-caption focus-visible:outline-2 focus-visible:outline-sidebar-ring">
        <option value="">Each agent&apos;s own</option>
        {data.models.map((m) => (
          <option key={m.model} value={m.model}>{m.model}</option>
        ))}
      </select>
      {picked && <p className="text-sidebar-foreground/70">${picked.inputPerMTok} in · ${picked.outputPerMTok} out, per 1M tokens</p>}
      {!data.active && data.last && <p className="truncate text-sidebar-foreground/70" title={data.last.model}>Last used: {data.last.model}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0">
        <dt className="text-sidebar-foreground/70">Today</dt><dd className="text-right tabular-nums">{sums(data.today)}</dd>
        <dt className="text-sidebar-foreground/70">This month</dt><dd className="text-right tabular-nums">{sums(data.month)}</dd>
      </dl>
      {!data.configured && <p className="text-destructive">OPENROUTER_API_KEY is not set.</p>}
      {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
    </Card>
  );
}
