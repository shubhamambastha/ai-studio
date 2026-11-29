"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StartRunButton } from "@/components/start-run";
import type { Pipeline } from "@/lib/mock-pipelines";

export function PipelinesList({ pipelines, filterable = false }: { pipelines: Pipeline[]; filterable?: boolean }) {
  const [q, setQ] = useState("");
  const [ws, setWs] = useState("");
  const shown = pipelines.filter((p) =>
    (!ws || p.workspace === ws) && (!q || `${p.name} ${p.description}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <div className="flex flex-col gap-4">
      {filterable && (
        <div className="flex flex-wrap gap-2">
          <Input aria-label="Search pipelines" placeholder="Search pipelines" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Workspace" className="h-9 rounded-lg border border-input bg-card px-3 text-sm" value={ws} onChange={(e) => setWs(e.target.value)}>
            <option value="">Workspace: all</option>
            {[...new Set(pipelines.map((p) => p.workspace))].map((w) => <option key={w}>{w}</option>)}
          </select>
        </div>
      )}
      {!shown.length && <p className="text-muted-foreground">No pipelines match.</p>}
      <ul className="grid gap-4 md:grid-cols-2">
        {shown.map((p) => (
          <li key={p.id}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold"><Link href={`/pipelines/${p.id}`} className="underline-offset-4 hover:underline">{p.name}</Link></h2>
                  <Badge className="ml-auto bg-secondary text-secondary-foreground">{p.workspace}</Badge>
                </div>
                <p className="text-sm">{p.description}</p>
                <p className="text-sm text-muted-foreground">{p.steps.join(", then ")}.</p>
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
                  {p.missingKey ? (
                    <>
                      <p className="flex-1 text-sm text-destructive">
                        {p.missingKey} <Link href="/settings" className="underline">Open Settings</Link>
                      </p>
                      <Button disabled>Start run</Button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-muted-foreground">Budget ${p.budget.default} (max ${p.budget.max})</span>
                      <StartRunButton p={p} />
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
