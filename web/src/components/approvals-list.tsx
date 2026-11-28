"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { Approval } from "@/lib/mock";

const age = (h: number) => (h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`);

export function ApprovalsList({ initial }: { initial: Approval[] }) {
  // oldest first
  const [items, setItems] = useState([...initial].sort((a, b) => b.waitingHours - a.waitingHours));
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const remove = (id: string) => { setItems((xs) => xs.filter((x) => x.id !== id)); setRejecting(null); setNote(""); setError(""); };
  function reject(id: string) {
    if (!note.trim()) return setError("A note is required to reject.");
    remove(id); // real app: POST the decision with the note
  }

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

              {rejecting === a.id && (
                <div className="flex flex-col gap-2">
                  <label htmlFor={`n-${a.id}`} className="text-sm text-muted-foreground">Note (required to reject)</label>
                  <Textarea id={`n-${a.id}`} value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={!!error} />
                  {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {a.runId && <Button variant="outline" nativeButton={false} render={<Link href={`/runs/${a.runId}`} />}>Open run</Button>}
                {!a.runId || a.kind === "external" ? (
                  <>
                    <Button onClick={() => remove(a.id)}><Check /> Approve</Button>
                    {rejecting === a.id ? (
                      <Button variant="outline" className="border-destructive text-destructive" onClick={() => reject(a.id)}>Confirm reject</Button>
                    ) : (
                      <Button variant="outline" className="border-destructive text-destructive" onClick={() => { setRejecting(a.id); setError(""); }}>Reject</Button>
                    )}
                  </>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
