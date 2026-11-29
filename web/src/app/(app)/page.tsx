import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Cost } from "@/components/workflows-list";
import { WorkspacesPanel } from "@/components/workspaces-panel";
import { age, runTone } from "@/lib/format";
import { approvals } from "@/lib/mock";
import { integrations } from "@/lib/mock-settings";
import { monthlyBudget, runs } from "@/lib/mock-runs";

const more = "text-sm font-medium underline-offset-4 hover:underline";

export default function Dashboard() {
  const waiting = [...approvals].sort((a, b) => b.waitingHours - a.waitingHours);
  const running = runs.filter((r) => r.status === "Running");
  const failed = runs.filter((r) => r.status === "Failed");
  const spent = runs.reduce((n, r) => n + r.spent, 0);
  const warnings = integrations.filter((i) => i.health !== "Healthy");

  const stats = [
    { label: "Needs your decision", value: String(waiting.length) },
    { label: "Running now", value: String(running.length) },
    { label: "Failed runs", value: String(failed.length) },
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-3xl font-semibold">Welcome back</h1>
          <p className="text-muted-foreground">Your studio at a glance</p>
        </div>
        <Button size="lg" nativeButton={false} render={<Link href="/pipelines" />}><Plus /> New workflow</Button>
      </header>

      {/* Decisions come first, on phone and desktop */}
      <section aria-labelledby="d-decisions" className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h2 id="d-decisions" className="text-xl font-semibold">Needs your decision</h2>
          {waiting.length > 0 && <Badge className="bg-accent text-accent-foreground">{waiting.length}</Badge>}
          <Link href="/approvals" className={`ml-auto ${more}`}>Open approvals →</Link>
        </div>
        {waiting.length ? (
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {waiting.map((a) => (
              <li key={a.id}>
                <Card className="h-full border-accent bg-accent/40"><CardContent className="flex h-full flex-col gap-2">
                  <div className="font-medium">{a.title}</div>
                  <div className="text-sm text-muted-foreground">{a.workspace} · {a.step}</div>
                  <div className="text-sm text-muted-foreground">Waiting {age(a.waitingHours)}</div>
                  <Button className="mt-auto self-start" nativeButton={false} render={<Link href={a.runId ? `/runs/${a.runId}` : "/approvals"} />}>Review</Button>
                </CardContent></Card>
              </li>
            ))}
          </ul>
        ) : (
          <Card><CardContent className="py-8 text-center text-muted-foreground">Nothing needs you right now.</CardContent></Card>
        )}
      </section>

      {warnings.length > 0 && (
        <section aria-labelledby="d-warn">
          <Card className="border-destructive/40"><CardContent className="flex flex-wrap items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 text-destructive" aria-hidden />
            <div className="flex-1">
              <h2 id="d-warn" className="font-medium">Integrations need attention</h2>
              <ul className="text-sm text-muted-foreground">{warnings.map((w) => <li key={w.name}>{w.name}: {w.health}</li>)}</ul>
            </div>
            <Button variant="outline" nativeButton={false} render={<Link href="/settings" />}>Open Settings</Button>
          </CardContent></Card>
        </section>
      )}

      <WorkspacesPanel />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}><CardContent className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">{s.label}</span><span className="text-3xl font-semibold">{s.value}</span>
          </CardContent></Card>
        ))}
        <Card><CardContent className="flex flex-col gap-1">
          <span className="text-sm text-muted-foreground">Spend this month</span>
          <span className="text-3xl font-semibold">${spent.toFixed(2)}</span>
          <div className="flex items-center gap-2"><Cost spent={spent} budget={monthlyBudget} /></div>
        </CardContent></Card>
      </section>

      {runs.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
          <p>No runs yet. Start your first one from a pipeline.</p>
          <div className="flex flex-wrap justify-center gap-2"><Button nativeButton={false} render={<Link href="/pipelines" />}>Start a run</Button><Button variant="outline" nativeButton={false} render={<Link href="/onboarding" />}>Finish setup</Button></div>
        </CardContent></Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-xl">Running</CardTitle></CardHeader>
            <CardContent>
              {running.length ? (
                <ul>
                  {running.map((r) => (
                    <li key={r.id} className="flex flex-col gap-2 border-t py-3 first:border-t-0 first:pt-0">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{r.name}</span><Badge className={runTone[r.status]}>{r.status}</Badge></div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <div className="h-1.5 w-32 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(r.stepsDone / r.stepsTotal) * 100}%` }} /></div>
                        {r.stepsDone} of {r.stepsTotal} steps · {r.workspace}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">Nothing is running.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <CardTitle className="text-xl">Recent runs</CardTitle>
              <Link href="/workflows" className={more}>View all →</Link>
            </CardHeader>
            <CardContent>
              <ul>
                {runs.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                    <span className="font-medium">{r.name}</span>
                    <Badge className={runTone[r.status]}>{r.status}</Badge>
                    <span className="ml-auto"><Cost spent={r.spent} budget={r.budget} /></span>
                    <span className="w-full text-sm text-muted-foreground">{r.workspace} · {r.started}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
