"use client";

import Link from "next/link";
import { useState } from "react";
import { Bot, Plus } from "lucide-react";
import { Empty, IconTile } from "@/components/accents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { api, describe } from "@/lib/api";
import { providers, type AgentSummary } from "@/lib/agents";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";

const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select aria-label={label} className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}: all</option>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}

export const EnabledBadge = ({ on }: { on: boolean }) => (
  <Badge className={on ? "bg-success-soft text-success" : "bg-muted text-muted-foreground"}>{on ? "Enabled" : "Disabled"}</Badge>
);

/** Shown wherever an agent's own model is, while the sidebar's pick replaces it. */
export function ModelOverride() {
  const active = useApi<{ active: string | null }>("/models").data?.active;
  return active ? <p role="note" className="rounded-lg bg-muted px-4 py-2 text-body">Every agent runs on <span className="font-semibold">{active}</span> right now, picked in the sidebar. An agent&apos;s own model is used again when you set that back to &ldquo;Each agent&apos;s own&rdquo;.</p> : null;
}

// GET /agents, with enable and disable through PATCH /agents/:id.
export function AgentsList() {
  const { data, error, loading, reload } = useApi<AgentSummary[]>("/agents");
  const workspaces = useWorkspaces().data ?? [];
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [failure, setFailure] = useState("");
  const [ws, setWs] = useState("");
  const [status, setStatus] = useState("");
  const [provider, setProvider] = useState("");

  if (loading) return <Loading what="agents" />;
  if (error) return <LoadError what="agents" error={error} reload={reload} />;

  const agents = (data ?? []).map((a) => ({ ...a, enabled: changed[a.id] ?? a.enabled }));
  const wsTitle = (id: string) => workspaces.find((w) => w.id === id)?.title ?? "";
  const tile = (a: AgentSummary) => <IconTile icon={Bot} kind={workspaces.find((w) => w.id === a.workspaceId)?.kind} />;
  const shown = agents.filter((a) =>
    (!ws || a.workspaceId === ws) && (!provider || a.provider === provider) && (!status || (status === "enabled") === a.enabled));

  async function toggle(a: AgentSummary) {
    setFailure("");
    try {
      await api(`/agents/${a.id}`, { method: "PATCH", body: { enabled: !a.enabled } });
      setChanged((c) => ({ ...c, [a.id]: !a.enabled }));
    } catch (e) {
      setFailure(`${a.name}: ${describe(e)}`);
    }
  }
  const toggleBtn = (a: AgentSummary) => <Button variant="ghost" size="sm" onClick={() => void toggle(a)}>{a.enabled ? "Disable" : "Enable"}</Button>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Filter label="Workspace" value={ws} onChange={setWs} options={workspaces.map((w) => [w.id, w.title])} />
        <Filter label="Status" value={status} onChange={setStatus} options={[["enabled", "Enabled"], ["disabled", "Disabled"]]} />
        <Filter label="Provider" value={provider} onChange={setProvider} options={Object.entries(providers)} />
      </div>
      <ModelOverride />
      {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}

      {!shown.length ? (
        <Empty icon={Bot} hue="blue">
          <p>{agents.length ? "No agents match these filters." : "No agents yet."}</p>
          {!agents.length && <Button nativeButton={false} render={<Link href="/agents/new" />}><Plus /> Create agent</Button>}
        </Empty>
      ) : (
        <>
          <Card className="hidden md:block"><CardContent className="overflow-x-auto">
            <table className="w-full text-body">
              <thead className="text-left text-muted-foreground">
                <tr>{["Name", "Workspace", "Provider / model", "Status", ""].map((h) => <th key={h} className="pb-2 pr-4 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id} className="border-t">
                    <td className="py-4 pr-4"><div className="flex items-center gap-4">{tile(a)}<div><Link href={`/agents/${a.id}`} className="tap inline-block font-semibold underline-offset-4 hover:underline">{a.name}</Link><div className="text-muted-foreground">{a.purpose}</div></div></div></td>
                    <td className="whitespace-nowrap pr-4">{wsTitle(a.workspaceId)}</td>
                    <td className="pr-4">{providers[a.provider]} · {a.model}</td>
                    <td className="pr-4"><EnabledBadge on={a.enabled} /></td>
                    <td className="text-right">{toggleBtn(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent></Card>

          <ul className="flex flex-col gap-4 md:hidden">
            {shown.map((a) => (
              <li key={a.id}><Card><CardContent className="flex flex-col gap-2">
                <div className="flex items-center gap-4">{tile(a)}<Link href={`/agents/${a.id}`} className="tap inline-block font-semibold underline-offset-4 hover:underline">{a.name}</Link><span className="ml-auto"><EnabledBadge on={a.enabled} /></span></div>
                <div className="text-body text-muted-foreground">{a.purpose}</div>
                <div className="flex items-center justify-between gap-2 text-body">{wsTitle(a.workspaceId)} · {providers[a.provider]} · {a.model}{toggleBtn(a)}</div>
              </CardContent></Card></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
