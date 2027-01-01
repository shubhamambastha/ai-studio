"use client";

import Link from "next/link";
import { useState } from "react";
import { Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentView } from "@/components/artifact-viewer";
import { GatePanel } from "@/components/gate-panel";
import { api, describe } from "@/lib/api";
import { age } from "@/lib/format";
import { approvalTitle, hoursSince, isExternal, usePendingApprovalList, type Approval } from "@/lib/approvals";
import { useApi } from "@/lib/use-api";

// A gate's preview points at the artifact it reviews; a ClickUp approval's preview is the exact task list.
type Preview = { artifactId?: string; forced?: boolean; tasks?: { ref: string; name: string }[] };
type Idea = { title: string; hook?: string; sourceIds?: string[] };
type Source = { id: string; title: string; url: string };

// The videos or pages an idea came from. The model writes these addresses, so only https ones become links.
const From = ({ sources }: { sources?: Source[] }) => sources?.length ? (
  <span className="block text-muted-foreground">From: {sources.map((s, n) => (
    <span key={s.id}>{n > 0 && ", "}{s.url.startsWith("https://") ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.title}</a> : s.title}</span>
  ))}</span>
) : null;

export function ApprovalCard({ a, onDone, openRun, expanded = true }: { a: Approval; onDone: () => void; openRun?: boolean; expanded?: boolean }) {
  const detail = useApi<{ preview: Preview }>(`/approvals/${a.id}`);
  const preview = detail.data?.preview;
  const artifact = useApi<{ content: { ideas?: Idea[]; sources?: Source[] } }>(preview?.artifactId ? `/artifacts/${preview.artifactId}` : null);
  const content = artifact.data?.content;
  const [pick, setPick] = useState<string>();
  const [now] = useState(Date.now); // read once, so a re-render doesn't change the age
  const choice = pick ?? content?.ideas?.[0]?.title; // ideas come ranked, so the first is the default pick

  async function decide(decision: "approved" | "rejected", note?: string) {
    await api(`/approvals/${a.id}/decision`, { method: "POST", body: { decision, note, ...(decision === "approved" && choice ? { choice } : {}) } });
    onDone();
  }

  const about = a.runInput.topic ?? a.runInput.idea;
  const hours = hoursSince(a.createdAt, now);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-headline">{approvalTitle(a)}</h2>
            {isExternal(a) && <Badge className="bg-accent-soft text-accent-soft-foreground">External action</Badge>}
            <span className="ml-auto text-body text-muted-foreground">Waiting {age(hours)}</span>
          </div>
          <div className="text-body text-muted-foreground">{[a.workspaceTitle, typeof about === "string" ? about : null, a.pipelineName].filter(Boolean).join(" · ")}
            {openRun && <> · <Link href={`/runs/${a.runId}`} className="tap underline underline-offset-4">Open run</Link></>}</div>
        </div>

        {detail.loading || artifact.loading ? (
          <div role="status" aria-busy="true"><span className="sr-only">Loading the preview…</span><Skeleton className="h-16 rounded-lg" /></div>
        ) : (
          <GatePanel bare rework={preview?.forced ? 2 : undefined}
            onApprove={() => decide("approved")} onReject={(note) => decide("rejected", note)}
            onCancel={() => decide("rejected", "Cancelled by the owner after the last rework.")}>
            {(detail.error || artifact.error) && <p role="alert" className="text-body text-destructive">Couldn&apos;t load the preview. {describe(detail.error ?? artifact.error)}</p>}
            {content?.ideas ? (
              <fieldset className="flex flex-col gap-2 rounded-lg bg-muted/60 p-4 text-body">
                <legend className="sr-only">Pick an idea</legend>
                {content.ideas.map((i) => (
                  <label key={i.title} className="flex min-h-11 gap-2 py-2">
                    <input type="radio" name={`pick-${a.id}`} value={i.title} checked={choice === i.title} onChange={() => setPick(i.title)} className="mt-1 size-4 shrink-0" />
                    <span><span className="font-semibold">{i.title}</span>{i.hook && <span className="block text-muted-foreground">{i.hook}</span>}
                      <From sources={content.sources?.filter((s) => i.sourceIds?.includes(s.id))} /></span>
                  </label>
                ))}
              </fieldset>
            ) : preview?.tasks ? (
              <>
                <ul className="list-disc rounded-lg bg-muted/60 py-4 pl-8 pr-4 text-body">{preview.tasks.map((t) => <li key={t.ref}>{t.name}</li>)}</ul>
                <p className="text-body text-muted-foreground">Approving creates these in ClickUp. This is the exact list.</p>
              </>
            ) : content ? (
              <details open={expanded} className="rounded-lg bg-muted/60 p-4 text-body">
                <summary className="tap cursor-pointer font-semibold">Output to review</summary>
                <div className="mt-2 max-h-[32rem] overflow-auto"><ContentView v={content} /></div>
              </details>
            ) : null}
          </GatePanel>
        )}
      </CardContent>
    </Card>
  );
}

// The inbox: approvals waiting for a decision, oldest first (the API's order). A decided one leaves the list.
export function ApprovalsList() {
  const { data, error, loading, reload } = usePendingApprovalList();
  const [done, setDone] = useState<string[]>([]);

  if (loading) return <div role="status" aria-busy="true"><span className="sr-only">Loading approvals…</span><Skeleton className="h-32 rounded-xl" /></div>;
  if (error)
    return (
      <div className="flex flex-wrap items-center gap-4">
        <p role="alert" className="flex-1 text-body">Couldn&apos;t load the approvals. {describe(error)}</p>
        <Button variant="outline" onClick={reload}>Try again</Button>
      </div>
    );

  const items = (data ?? []).filter((a) => !done.includes(a.id));
  if (!items.length)
    return (
      <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
        <Inbox className="size-8" /><p>Nothing needs you right now.</p>
      </CardContent></Card>
    );

  return (
    <ul className="flex flex-col gap-4">
      {items.map((a, i) => <li key={a.id}><ApprovalCard a={a} openRun expanded={i === 0} onDone={() => setDone((d) => [...d, a.id])} /></li>)}
    </ul>
  );
}
