import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { runTone } from "@/lib/format";
import { agents } from "@/lib/mock";
import { findAgent, formFor, tools } from "@/lib/mock-agent-config";
import { runs } from "@/lib/mock-runs";

export const instant = false;
export const generateStaticParams = () => agents.map((a) => ({ id: a.id }));

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Card><CardHeader><CardTitle className="text-xl">{title}</CardTitle></CardHeader><CardContent>{children}</CardContent></Card>
);
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex gap-3 border-t py-2 text-sm first:border-t-0 first:pt-0"><dt className="w-40 shrink-0 text-muted-foreground">{k}</dt><dd>{v}</dd></div>
);

export default async function AgentDetailPage({ params }: PageProps<"/agents/[id]">) {
  const { id } = await params;
  const agent = findAgent(id);
  if (!agent) notFound();
  const f = formFor(agent);
  const used = tools.filter((t) => f.tools.includes(t.id));
  // mock: the real list is the runs where this agent executed. Here, runs in its workspace.
  const recent = runs.filter((r) => r.workspace === agent.workspace).slice(0, 3);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link href="/agents" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Agents</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{agent.name}</h1>
        <Badge className={agent.enabled ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground"}>{agent.enabled ? "Enabled" : "Disabled"}</Badge>
        <span className="flex-1 text-sm text-muted-foreground">{agent.workspace} · {agent.provider} · {agent.model} · Last used {agent.lastUsed.toLowerCase()}</span>
        <Button nativeButton={false} render={<Link href={`/agents/${agent.id}/edit`} />}><Pencil /> Edit</Button>
      </header>
      <p>{agent.purpose}</p>

      <Section title="Instructions">
        <p className="whitespace-pre-wrap text-sm">{f.instructions}</p>
      </Section>

      <div className="grid items-start gap-4 md:grid-cols-2">
        <Section title="Tools">
          {used.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {used.map((t) => <li key={t.id}><span className="font-medium">{t.label}</span><span className="block text-muted-foreground">{t.effect}</span></li>)}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No tools. This agent only writes text.</p>}
        </Section>
        <Section title="Settings">
          <dl>
            <Row k="Temperature" v={f.temperature} />
            <Row k="Output limit" v={`${f.maxOutput} tokens`} />
            <Row k="Memory" v={f.memoryScope} />
            <Row k="External writes" v={f.externalWrites ? "Allowed, after your approval" : "Not allowed"} />
            <Row k="Network access" v={f.network ? "Allowed" : "Not allowed"} />
            <Row k="Returns" v={f.outputSchema} />
          </dl>
        </Section>
      </div>

      <Section title="Recent runs">
        {recent.length ? (
          <ul>
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                <span className="font-medium">{r.name}</span>
                <Badge className={runTone[r.status]}>{r.status}</Badge>
                <span className="ml-auto text-sm text-muted-foreground">{r.pipeline} · {r.started}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">This agent hasn&apos;t been used in a run yet.</p>}
      </Section>
    </div>
  );
}
