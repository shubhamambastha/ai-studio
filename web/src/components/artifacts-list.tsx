"use client";

import Link from "next/link";
import { useState } from "react";
import { FileText } from "lucide-react";
import { Empty, IconTile } from "@/components/accents";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { outputSchemas } from "@/lib/agents";
import { kindLabel, useArtifacts } from "@/lib/artifacts";
import { midnight } from "@/lib/format";
import { useWorkspaces } from "@/lib/workspaces";

const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";

// GET /artifacts, newest first. The filters go to the API as query parameters.
export function ArtifactsList() {
  const [kind, setKind] = useState("");
  const [ws, setWs] = useState("");
  const [range, setRange] = useState("");
  const [approved, setApproved] = useState("");
  const query = [kind && `&kind=${kind}`, ws && `&workspaceId=${ws}`, range && `&from=${midnight(Number(range))}`, approved && `&approved=${approved}`].join("");
  const { data, error, loading, reload } = useArtifacts(query);
  const workspaces = useWorkspaces().data ?? [];

  const sel = (label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <select aria-label={label} className={selectCls} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">{label}: all</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {sel("Kind", kind, setKind, outputSchemas.map((k) => [k, kindLabel(k)]))}
        {sel("Workspace", ws, setWs, workspaces.map((w) => [w.id, w.title]))}
        {sel("Date", range, setRange, [["7", "Last 7 days"], ["30", "Last 30 days"]])}
        {sel("Approved", approved, setApproved, [["true", "Approved"], ["false", "Not approved"]])}
      </div>

      {loading ? <Loading what="artifacts" /> : error ? <LoadError what="artifacts" error={error} reload={reload} /> : !data?.items.length ? (
        query ? <p className="text-muted-foreground">No artifacts match these filters.</p> : (
          <Empty icon={FileText} hue="red"><p>Artifacts appear here after a run.</p>
          </Empty>
        )
      ) : (
        <ul className="flex flex-col gap-4">
          {data.items.map((a) => (
            <li key={a.id}>
              <Link href={`/artifacts/${a.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
                <Card className="transition-colors hover:bg-muted/50"><CardContent className="flex items-center gap-4">
                  <IconTile icon={FileText} kind={workspaces.find((w) => w.id === a.workspaceId)?.kind} />
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="text-body font-semibold">{a.title}</span>
                  <Badge className="bg-secondary text-secondary-foreground">{kindLabel(a.kind)}</Badge>
                  {a.approved && <Badge className="bg-success-soft text-success">Approved</Badge>}
                  <span className="w-full text-body text-muted-foreground sm:ml-auto sm:w-auto">{[a.workspaceTitle, a.pipelineName, new Date(a.createdAt).toLocaleDateString()].filter(Boolean).join(" · ")}</span>
                  </div>
                </CardContent></Card>
              </Link>
            </li>
          ))}
          {data.nextCursor && <li className="text-body text-muted-foreground">Showing the newest {data.items.length} artifacts.</li>}
        </ul>
      )}
    </div>
  );
}
