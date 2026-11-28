"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CopyButton } from "@/components/copy-button";
import { when } from "@/lib/format";
import { draftKinds, draftStatuses, type Draft, type DraftStatus } from "@/lib/mock-drafts";

const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";
const tone: Record<DraftStatus, string> = {
  "Needs review": "bg-accent text-accent-foreground",
  Approved: "bg-secondary text-secondary-foreground",
  Published: "bg-muted text-muted-foreground",
};

export function DraftsLibrary({ initial }: { initial: Draft[] }) {
  const [items, setItems] = useState(initial);
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");

  const shown = items.filter((d) => (!kind || d.kind === kind) && (!status || d.status === status));
  const markPublished = (id: string) => setItems((xs) => xs.map((d) => (d.id === id ? { ...d, status: "Published" } : d))); // real app: PATCH /drafts/:id

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Kind" className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Kind: all</option>{draftKinds.map((k) => <option key={k}>{k}</option>)}
        </select>
        <select aria-label="Status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Status: all</option>{draftStatuses.map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="ml-auto self-center text-sm text-muted-foreground">You publish manually. Mark a draft once you have.</span>
      </div>

      {!items.length ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
          <FileText className="size-8" /><p>Hooks, captions and reel drafts appear here after a run.</p>
        </CardContent></Card>
      ) : !shown.length ? (
        <p className="text-muted-foreground">No drafts match these filters.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((d) => (
            <li key={d.id}>
              <Card><CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-secondary text-secondary-foreground">{d.kind}</Badge>
                  <Badge className={tone[d.status]}>{d.status}</Badge>
                  <span className="ml-auto text-sm text-muted-foreground">{when(d.daysAgo)}</span>
                </div>
                <p className="whitespace-pre-wrap">{d.text}</p>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span>From {d.artifactId ? <Link href={`/artifacts/${d.artifactId}`} className="underline">{d.source}</Link> : d.source}</span>
                  <span className="ml-auto flex gap-2">
                    <CopyButton text={d.text} label="Copy text" />
                    {d.status === "Approved" && <Button size="sm" onClick={() => markPublished(d.id)}><Check /> Mark as published</Button>}
                  </span>
                </div>
              </CardContent></Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
