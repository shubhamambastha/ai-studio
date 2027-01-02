"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, FileText } from "lucide-react";
import { Empty } from "@/components/accents";
import type { Hue } from "@/lib/hues";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CopyButton } from "@/components/copy-button";
import { LoadError, Loading } from "@/components/load-state";
import { api, describe } from "@/lib/api";
import { draftKindName, draftStatus, draftStatuses, useDrafts, type Draft, type DraftKind, type DraftStatus } from "@/lib/drafts";

const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";
const tone: Record<DraftStatus, string> = {
  "Not approved": "bg-accent-soft text-accent-soft-foreground",
  Approved: "bg-success-soft text-success",
  Published: "bg-muted text-muted-foreground",
};

const hue: Record<DraftKind, Hue> = { hook: "red", caption: "blue", cta: "aqua" };

// GET /drafts, and PATCH /drafts/:artifactId to record that you posted one.
export function DraftsLibrary() {
  const { data, error, loading, reload } = useDrafts();
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");

  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null);

  const items = data ?? [];
  const shown = items.filter((d) => (!kind || d.kind === kind) && (!status || draftStatus(d) === status));

  async function mark(d: Draft, published: boolean) {
    setBusy(true); setFailed(null);
    try {
      await api(`/drafts/${d.artifactId}`, { method: "PATCH", body: { kind: d.kind, index: d.index, published } });
      reload();
    } catch (e) { setFailed({ id: d.id, text: describe(e) }); } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Kind" className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Kind: all</option>{Object.entries(draftKindName).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Status: all</option>{draftStatuses.map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="ml-auto self-center text-body text-muted-foreground">You publish manually. Mark a draft once you have.</span>
      </div>

      {loading && !data ? <Loading what="drafts" /> : error ? <LoadError what="drafts" error={error} reload={reload} /> : !items.length ? (
        <Empty icon={FileText} hue="yellow"><p>Drafts appear here once a run turns an approved script into Instagram posts.</p>
        </Empty>
      ) : !shown.length ? (
        <p className="text-muted-foreground">No drafts match these filters.</p>
      ) : (
        <ul className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          {shown.map((d) => (
            <li key={d.id}>
              <Card glow={hue[d.kind]}><CardContent className="flex flex-col gap-4">
                <p className="whitespace-pre-wrap text-body">{d.text}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-secondary text-secondary-foreground">{draftKindName[d.kind]}</Badge>
                  <Badge className={tone[draftStatus(d)]}>{draftStatus(d)}</Badge>
                  <span className="ml-auto text-body text-muted-foreground">{new Date(d.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-body text-muted-foreground">
                  <Link href={`/artifacts/${d.artifactId}`} className="tap inline-block underline">From {d.title}</Link>
                  <span className="ml-auto flex gap-2">
                    <CopyButton text={d.text} label="Copy text" />
                    {draftStatus(d) === "Approved" && <Button size="sm" disabled={busy} onClick={() => void mark(d, true)}><Check /> Mark as published</Button>}
                    {d.publishedAt && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void mark(d, false)}>Not published</Button>}
                  </span>
                </div>
                {failed?.id === d.id && <p role="alert" className="text-body text-destructive">{failed.text}</p>}
              </CardContent></Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
