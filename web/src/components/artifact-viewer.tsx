"use client";

import Link from "next/link";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { when } from "@/components/artifacts-list";
import type { Artifact } from "@/lib/mock-artifacts";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const text = (c: React.ReactNode): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map(text).join("") : "");

// react-markdown never renders raw HTML by default; links are limited to http(s) below.
const components = {
  h1: (p: React.ComponentProps<"h1">) => <h1 className="mb-3 mt-6 text-2xl font-semibold first:mt-0" {...p} />,
  h2: ({ children, ...p }: React.ComponentProps<"h2">) => <h2 id={slug(text(children))} className="mb-2 mt-6 scroll-mt-4 text-xl font-semibold first:mt-0" {...p}>{children}</h2>,
  p: (p: React.ComponentProps<"p">) => <p className="my-2 leading-relaxed" {...p} />,
  ul: (p: React.ComponentProps<"ul">) => <ul className="my-2 list-disc pl-6" {...p} />,
  ol: (p: React.ComponentProps<"ol">) => <ol className="my-2 list-decimal pl-6" {...p} />,
  a: ({ href, ...p }: React.ComponentProps<"a">) => (/^https?:\/\//.test(href ?? "") ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline" {...p} /> : <span {...p} />),
};

export function ArtifactViewer({ a }: { a: Artifact }) {
  const [copied, setCopied] = useState(false);
  const outline = a.kind === "Script" ? [...a.markdown.matchAll(/^## (.+)$/gm)].map((m) => m[1]) : [];

  async function copy() {
    try { await navigator.clipboard.writeText(a.markdown); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href="/artifacts" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Artifacts</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{a.title}</h1>
        <Badge className="bg-secondary text-secondary-foreground">{a.kind}</Badge>
        <span className="flex-1 text-sm text-muted-foreground">{a.workspace} · {a.run} · {when(a.daysAgo)}</span>
        <Button variant="outline" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
      </header>

      <div className={outline.length ? "grid items-start gap-4 lg:grid-cols-[220px_1fr]" : ""}>
        {outline.length > 0 && (
          <Card className="lg:sticky lg:top-4"><CardContent>
            <h2 className="mb-2 text-sm font-medium text-muted-foreground">Outline</h2>
            <ol className="flex flex-col gap-1 text-sm">
              {outline.map((h) => <li key={h}><a href={`#${slug(h)}`} className="hover:underline">{h}</a></li>)}
            </ol>
          </CardContent></Card>
        )}
        <Card><CardContent>
          <ReactMarkdown components={components}>{a.markdown}</ReactMarkdown>
          <section className="mt-8 border-t pt-4">
            <h2 className="mb-2 text-sm font-medium text-muted-foreground">Sources</h2>
            {a.sources.length ? (
              <ul className="list-disc pl-6 text-sm">
                {a.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.label}</a></li>)}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No sources for this artifact.</p>}
          </section>
        </CardContent></Card>
      </div>
    </div>
  );
}
