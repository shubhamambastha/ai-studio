import Link from "next/link";
import { Check, FileText, Play, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { projects, stats, steps, type Status } from "@/lib/mock";
import { cn } from "@/lib/utils";

const statusStyle: Record<Status, string> = {
  "In progress": "bg-secondary text-secondary-foreground",
  Completed: "bg-border text-foreground",
  Failed: "bg-destructive/15 text-destructive",
  Queued: "bg-muted text-muted-foreground",
};

export default function Dashboard() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-3xl font-semibold">Good morning, Alex</h1>
          <p className="text-muted-foreground">Your studio at a glance</p>
        </div>
        <Button size="lg"><Plus /> New workflow</Button>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardContent className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">{s.label}</span>
              <span className="text-3xl font-semibold">
                {s.value} {s.sub && <span className="text-base font-normal text-muted-foreground">{s.sub}</span>}
              </span>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle className="text-xl">Recent workflow</CardTitle>
            <Badge className="bg-accent text-accent-foreground">Awaiting approval</Badge>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <ol className="grid grid-cols-4 gap-2 text-center text-xs">
              {steps.map((s) => (
                <li key={s.label} className={cn("flex flex-col items-center gap-1", s.state === "todo" && "text-muted-foreground")}>
                  <span className={cn("grid size-6 place-items-center rounded-full border-2",
                    s.state === "done" && "border-primary bg-primary text-primary-foreground",
                    s.state === "current" && "border-primary")}>
                    {s.state === "done" && <Check className="size-3.5" />}
                  </span>
                  {s.label}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3">
              <FileText className="text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">Why small teams are replacing spreadsheets</div>
                <div className="text-sm text-muted-foreground">Script · Draft v1 · 23 min ago</div>
              </div>
              <Button nativeButton={false} render={<Link href="/runs/run-1" />}>Review script</Button>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-accent/60">
          <CardHeader><CardTitle className="text-xl">Needs your approval</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-4">
            <div className="grid h-24 w-36 max-w-full shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground"><Play /></div>
            <div className="flex flex-col items-start gap-2">
              <div className="font-medium">YouTube · 8:42</div>
              <Badge className="bg-secondary text-secondary-foreground"><Check /> Cut and captions ready</Badge>
              <div className="flex gap-2">
                <Button variant="outline">Preview</Button>
                <Button nativeButton={false} render={<Link href="/runs/run-1" />}>Approve</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle className="text-xl">Recent projects</CardTitle>
          <Link href="/workflows" className="text-sm font-medium underline-offset-4 hover:underline">View all projects →</Link>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>{["Project", "Workspace", "Status", "Progress", "Updated"].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.name} className="border-t">
                  <td className="py-3"><div className="font-medium">{p.name}</div><div className="text-muted-foreground">{p.sub}</div></td>
                  <td>{p.workspace}</td>
                  <td><Badge className={statusStyle[p.status]}>{p.status}</Badge></td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${p.progress}%` }} /></div>
                      <span className="text-muted-foreground">{p.progress}%</span>
                    </div>
                  </td>
                  <td className="text-muted-foreground">{p.updated}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
