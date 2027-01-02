"use client";

import Link from "next/link";
import { Bot, Pencil } from "lucide-react";
import { IconTile } from "@/components/accents";
import { BackLink } from "@/components/nav-links";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AgentEditor, formOf } from "@/components/agent-editor";
import { EnabledBadge, ModelOverride } from "@/components/agents-list";
import { LoadError } from "@/components/load-state";
import { NotFoundCard } from "@/components/not-found-card";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { providers, tools, type Agent } from "@/lib/agents";
import type { Hue } from "@/lib/hues";
import { useApi } from "@/lib/use-api";
import { useWorkspaces } from "@/lib/workspaces";

const Section = ({ title, hue, children }: { title: string; hue: Hue; children: React.ReactNode }) => (
  <Card glow={hue}><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent>{children}</CardContent></Card>
);
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex gap-4 border-t py-2 text-body first:border-t-0 first:pt-0 last:pb-0"><dt className="w-40 shrink-0 text-muted-foreground">{k}</dt><dd>{v}</dd></div>
);

// GET /agents/:id, with the loading, not-found and error states both agent pages share.
function useAgent(id: string) {
  const r = useApi<Agent>(`/agents/${id}`);
  const fallback = r.error?.status === 404 ? <NotFoundCard /> : r.error ? <LoadError what="agent" error={r.error} reload={r.reload} /> : !r.data ? <PageSkeleton variant="detail" /> : null;
  return { agent: r.data, fallback };
}

export function AgentDetail({ id }: { id: string }) {
  const { agent, fallback } = useAgent(id);
  const ws = useWorkspaces().data?.find((w) => w.id === agent?.workspaceId);
  if (!agent) return fallback;
  const used = agent.allowedTools.map((t) => tools.find((x) => x.id === t) ?? { id: t, label: t, effect: "" });

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <BackLink href="/agents">Agents</BackLink>
        <div className="flex flex-wrap items-center gap-4">
          <IconTile icon={Bot} kind={ws?.kind} />
          <h1 className="text-title">{agent.name}</h1>
          <EnabledBadge on={agent.enabled} />
          <span className="flex-1 text-body text-muted-foreground">{[ws?.title, providers[agent.provider], agent.model].filter(Boolean).join(" · ")}</span>
          <Button nativeButton={false} render={<Link href={`/agents/${agent.id}/edit`} />}><Pencil /> Edit</Button>
        </div>
        <p>{agent.purpose}</p>
      </header>
      <ModelOverride />

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
      <Section title="Instructions" hue="blue"><p className="whitespace-pre-wrap text-body">{agent.systemPrompt}</p></Section>

      <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
        <Section title="Tools" hue="aqua">
          {used.length ? (
            <ul className="flex flex-col gap-2 text-body">
              {used.map((t) => <li key={t.id}><span className="font-semibold">{t.label}</span>{t.effect && <span className="block text-muted-foreground">{t.effect}</span>}</li>)}
            </ul>
          ) : <p className="text-body text-muted-foreground">No tools. This agent only writes text.</p>}
        </Section>
        <Section title="Settings" hue="yellow">
          <dl>
            <Row k="Temperature" v={agent.temperature} />
            <Row k="Output limit" v={`${agent.maxOutputTokens} tokens`} />
            <Row k="Memory" v="This workspace only" />
            <Row k="External writes" v={agent.executionPermissions.externalWrites ? "Allowed, after your approval" : "Not allowed"} />
            <Row k="Network access" v={agent.executionPermissions.network ? "Allowed" : "Not allowed"} />
            <Row k="Returns" v={agent.outputSchema?.replaceAll("_", " ") ?? "Plain text"} />
            {Object.keys(agent.providerOptions).length > 0 && <Row k="Provider options" v={<code className="text-caption">{JSON.stringify(agent.providerOptions)}</code>} />}
          </dl>
        </Section>
      </div>
      </div>
    </div>
  );
}

export function AgentEdit({ id }: { id: string }) {
  const { agent, fallback } = useAgent(id);
  if (!agent) return fallback;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/agents" title={<>Edit {agent.name}</>} />
      <AgentEditor agentId={agent.id} initial={formOf(agent)} enabled={agent.enabled} />
    </div>
  );
}
