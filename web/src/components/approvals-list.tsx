"use client";

import Link from "next/link";
import { useState } from "react";
import { Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { GatePanel } from "@/components/gate-panel";
import { age } from "@/lib/format";
import type { Approval } from "@/lib/mock";


export function ApprovalsList({ initial }: { initial: Approval[] }) {
  // oldest first
  const [items, setItems] = useState([...initial].sort((a, b) => b.waitingHours - a.waitingHours));

  const remove = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id)); // real app: POST the decision (and note) first

  if (!items.length)
    return (
      <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
        <Inbox className="size-8" /><p>Nothing needs you right now.</p>
      </CardContent></Card>
    );

  return (
    <ul className="flex flex-col gap-3">
      {items.map((a) => (
        <li key={a.id}>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">{a.title}</h2>
                <Badge className={a.kind === "external" ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground"}>
                  {a.kind === "external" ? "External action" : "Gate"}
                </Badge>
                <span className="ml-auto text-sm text-muted-foreground">Waiting {age(a.waitingHours)}</span>
              </div>
              <div className="text-sm text-muted-foreground">{a.workspace} · {a.run} · {a.step}</div>
              <ul className="list-disc rounded-lg bg-muted/60 py-2 pl-8 pr-3 text-sm">
                {a.preview.map((p) => <li key={p}>{p}</li>)}
              </ul>
              {a.kind === "external" && <p className="text-sm text-muted-foreground">Approving creates these in ClickUp. This is the exact list.</p>}

              {a.runId && <div><Button variant="outline" nativeButton={false} render={<Link href={`/runs/${a.runId}`} />}>Open run</Button></div>}
              {(!a.runId || a.kind === "external") && (
                <GatePanel bare onApprove={() => remove(a.id)} onReject={() => remove(a.id)} />
              )}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
