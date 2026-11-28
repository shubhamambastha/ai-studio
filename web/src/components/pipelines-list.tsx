"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StartRunButton } from "@/components/start-run";
import type { Pipeline } from "@/lib/mock-pipelines";

export function PipelinesList({ pipelines }: { pipelines: Pipeline[] }) {
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {pipelines.map((p) => (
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
  );
}
