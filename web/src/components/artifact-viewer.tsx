"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/load-state";
import { NotFoundCard } from "@/components/not-found-card";
import { PageSkeleton } from "@/components/page-skeleton";
import { StartRunButton } from "@/components/start-run";
import { kindLabel, type Artifact } from "@/lib/artifacts";
import { fieldsOf, usePipelines } from "@/lib/pipelines";
import { useApi } from "@/lib/use-api";

const label = (k: string) => { const s = k.replace(/([A-Z])/g, " $1").replaceAll("_", " ").toLowerCase(); return s[0].toUpperCase() + s.slice(1); };
const scalar = (v: unknown) => v === null || typeof v !== "object";
// Postgres keeps jsonb keys shortest first, which puts a section's text above its name. What names a thing goes first.
const NAMES = ["id", "title", "name", "section", "persona", "claim", "risk", "question"];
const rank = (k: string) => (NAMES.includes(k) ? NAMES.indexOf(k) : NAMES.length);
const entries = (v: unknown) => Object.entries(v as Record<string, unknown>).sort(([a], [b]) => rank(a) - rank(b));
const isLink = (v: unknown): v is string => typeof v === "string" && /^https?:\/\/\S+$/.test(v);
const Text = ({ v }: { v: unknown }) => (isLink(v) ? <a href={v} target="_blank" rel="noopener noreferrer" className="break-all underline">{v}</a> : <>{String(v)}</>);

// Any structured output (docs/output-schemas.md), shown as headed fields, lists and numbered items. One renderer for every
// kind, so a new kind shows without code here. Text is rendered as text, never as HTML.
export function ContentView({ v }: { v: unknown }) {
  if (v == null || v === "") return <span className="text-muted-foreground">–</span>;
  if (scalar(v)) return <span className="whitespace-pre-wrap"><Text v={v} /></span>;
  if (Array.isArray(v)) {
    if (!v.length) return <span className="text-muted-foreground">None</span>;
    if (v.every(scalar)) return <ul className="list-disc pl-6">{v.map((x, i) => <li key={i}><Text v={x} /></li>)}</ul>;
    return <ol className="flex flex-col gap-3">{v.map((x, i) => <li key={i} className="rounded-lg border p-3"><ContentView v={x} /></li>)}</ol>;
  }
  return (
    <dl className="flex flex-col gap-2">
      {entries(v).map(([k, x]) => (
        <div key={k}><dt className="text-sm font-medium text-muted-foreground">{label(k)}</dt><dd><ContentView v={x} /></dd></div>
      ))}
    </dl>
  );
}

/** The same content as plain text, for the Copy button. */
export function contentText(v: unknown, depth = 0): string {
  if (v == null) return "";
  if (scalar(v)) return String(v);
  if (Array.isArray(v)) return v.map((x) => (scalar(x) ? `- ${x}` : contentText(x, depth))).join(depth ? "\n" : "\n\n");
  return entries(v).map(([k, x]) => (scalar(x) ? `${label(k)}: ${String(x ?? "")}` : `${label(k)}\n${contentText(x, depth + 1)}`)).join("\n");
}

export function ArtifactViewer({ id }: { id: string }) {
  const { data: a, error, reload } = useApi<Artifact>(`/artifacts/${id}`);
  const pipelines = usePipelines().data;
  const [copied, setCopied] = useState(false);
  if (error?.status === 404) return <NotFoundCard />;
  if (error) return <LoadError what="artifact" error={error} reload={reload} />;
  if (!a) return <PageSkeleton variant="detail" />;
  // The title is the heading and the sources have their own list below.
  // An agent with no output schema returns plain text, which is shown as it is.
  const body = typeof a.content === "string" ? a.content : Object.fromEntries(Object.entries(a.content).filter(([k]) => k !== "sources" && k !== "title"));

  // The pipelines that take this artifact as their input, such as "Script to Instagram drafts".
  const next = !a.approved ? [] : (pipelines ?? []).flatMap((p) => {
    const field = fieldsOf(p.inputSchema).find((f) => f.artifactKind === a.kind);
    return field ? [{ p, initial: { [field.name]: a.id } }] : [];
  });

  async function copy() {
    try { await navigator.clipboard.writeText(contentText(a!.content)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href="/artifacts" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Artifacts</Link>
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{a.title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge className="bg-secondary text-secondary-foreground">{kindLabel(a.kind)}</Badge>
          {a.approved && <Badge className="bg-accent text-accent-foreground">Approved</Badge>}
          <span>{[a.workspaceTitle, a.pipelineName, new Date(a.createdAt).toLocaleString()].filter(Boolean).join(" · ")}</span>
          {a.runId && <Link href={`/runs/${a.runId}`} className="underline underline-offset-4">Open run</Link>}
        </div>
        {/* One filled button: the next pipeline if there is one, else Copy */}
        <div className="flex flex-wrap gap-2">
          {next.map(({ p, initial }, i) => <StartRunButton key={p.id} p={p} label={p.title ?? p.name} initial={initial} variant={i ? "outline" : undefined} />)}
          <Button variant={next.length ? "outline" : "default"} onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
        </div>
      </header>

      <Card><CardContent>
        <ContentView v={body} />
        <section className="mt-8 border-t pt-4">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Sources</h2>
          {a.sources.length ? (
            <ul className="list-disc pl-6 text-sm">
              {a.sources.map((s, i) => (
                <li key={s.url ?? i}>{isLink(s.url) ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.title ?? s.url}</a> : s.title ?? JSON.stringify(s)}</li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No sources for this artifact.</p>}
        </section>
      </CardContent></Card>
      {a.uri && <Card><CardHeader><CardTitle className="text-base">File</CardTitle></CardHeader><CardContent className="text-sm break-all">{a.uri}</CardContent></Card>}
    </div>
  );
}
