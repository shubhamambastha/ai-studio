"use client";

import Link from "next/link";
import { useState } from "react";
import { Bot, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Agent } from "@/lib/mock";

const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";
const uniq = (xs: string[]) => [...new Set(xs)];

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <select aria-label={label} className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}: all</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  );
}

export function AgentsList({ initial }: { initial: Agent[] }) {
  const [agents, setAgents] = useState(initial);
  const [ws, setWs] = useState("");
  const [status, setStatus] = useState("");
  const [provider, setProvider] = useState("");

  const shown = agents.filter((a) =>
    (!ws || a.workspace === ws) && (!provider || a.provider === provider) &&
    (!status || (status === "Enabled") === a.enabled));
  const toggle = (id: string) => setAgents((xs) => xs.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))); // real app: PATCH /agents/:id

  const pill = (a: Agent) => (
    <Badge className={a.enabled ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground"}>{a.enabled ? "Enabled" : "Disabled"}</Badge>
  );
  const toggleBtn = (a: Agent) => <Button variant="outline" size="sm" onClick={() => toggle(a.id)}>{a.enabled ? "Disable" : "Enable"}</Button>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Filter label="Workspace" value={ws} onChange={setWs} options={uniq(initial.map((a) => a.workspace))} />
        <Filter label="Status" value={status} onChange={setStatus} options={["Enabled", "Disabled"]} />
        <Filter label="Provider" value={provider} onChange={setProvider} options={uniq(initial.map((a) => a.provider))} />
      </div>

      {!shown.length ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
          <Bot className="size-8" />
          <p>{agents.length ? "No agents match these filters." : "No agents yet."}</p>
          {!agents.length && <Button nativeButton={false} render={<Link href="/agents/new" />}><Plus /> Create agent</Button>}
        </CardContent></Card>
      ) : (
        <>
          <Card className="hidden md:block"><CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>{["Name", "Workspace", "Provider / model", "Status", "Last used", ""].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id} className="border-t">
                    <td className="py-3"><Link href={`/agents/${a.id}`} className="font-medium underline-offset-4 hover:underline">{a.name}</Link><div className="text-muted-foreground">{a.purpose}</div></td>
                    <td>{a.workspace}</td>
                    <td>{a.provider} · {a.model}</td>
                    <td>{pill(a)}</td>
                    <td className="text-muted-foreground">{a.lastUsed}</td>
                    <td className="text-right">{toggleBtn(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent></Card>

          <ul className="flex flex-col gap-3 md:hidden">
            {shown.map((a) => (
              <li key={a.id}><Card><CardContent className="flex flex-col gap-2">
                <div className="flex items-center gap-2"><Link href={`/agents/${a.id}`} className="font-medium underline-offset-4 hover:underline">{a.name}</Link><span className="ml-auto">{pill(a)}</span></div>
                <div className="text-sm text-muted-foreground">{a.purpose}</div>
                <div className="text-sm">{a.workspace} · {a.provider} · {a.model}</div>
                <div className="flex items-center justify-between text-sm text-muted-foreground">Last used {a.lastUsed}{toggleBtn(a)}</div>
              </CardContent></Card></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
