"use client";

import Link from "next/link";
import { useState } from "react";
import { FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { Artifact } from "@/lib/mock-artifacts";

export const when = (d: number) => (d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`);
const uniq = (xs: string[]) => [...new Set(xs)];
const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";

export function ArtifactsList({ items }: { items: Artifact[] }) {
  const [kind, setKind] = useState("");
  const [ws, setWs] = useState("");
  const [range, setRange] = useState("");

  const shown = items.filter((a) => (!kind || a.kind === kind) && (!ws || a.workspace === ws) && (!range || a.daysAgo <= Number(range)));
  const sel = (label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <select aria-label={label} className={selectCls} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">{label}: all</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {sel("Kind", kind, setKind, uniq(items.map((a) => a.kind)).map((k) => [k, k]))}
        {sel("Workspace", ws, setWs, uniq(items.map((a) => a.workspace)).map((k) => [k, k]))}
        {sel("Date", range, setRange, [["7", "Last 7 days"], ["30", "Last 30 days"]])}
      </div>

      {!items.length ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
          <FileText className="size-8" /><p>Artifacts appear here after a run.</p>
        </CardContent></Card>
      ) : !shown.length ? (
        <p className="text-muted-foreground">No artifacts match these filters.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((a) => (
            <li key={a.id}>
              <Link href={`/artifacts/${a.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
                <Card className="transition-colors hover:bg-muted/50"><CardContent className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Badge className="bg-secondary text-secondary-foreground">{a.kind}</Badge>
                  <span className="font-medium">{a.title}</span>
                  <span className="w-full text-sm text-muted-foreground sm:ml-auto sm:w-auto">{a.workspace} · {a.run} · {when(a.daysAgo)}</span>
                </CardContent></Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
