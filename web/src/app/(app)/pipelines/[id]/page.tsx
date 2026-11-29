import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StartRunButton } from "@/components/start-run";
import { Cost } from "@/components/workflows-list";
import { runTone } from "@/lib/format";
import { pipelines } from "@/lib/mock-pipelines";
import { runInputs, runs } from "@/lib/mock-runs";

export const instant = false;
export const generateStaticParams = () => pipelines.map((p) => ({ id: p.id }));

// A step written as "your ..." (your pick, your approval) is a gate where the run waits for you.
const isGate = (step: string) => step.startsWith("your ");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const typeLabel = { text: "Short text", textarea: "Long text", select: "Choice" } as const;

export default async function PipelinePage({ params }: PageProps<"/pipelines/[id]">) {
  const { id } = await params;
  const p = pipelines.find((x) => x.id === id);
  if (!p) notFound();
  const past = runs.filter((r) => r.pipeline === p.name);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link href="/pipelines" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Pipelines</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{p.name}</h1>
        <Badge className="bg-secondary text-secondary-foreground">{p.workspace}</Badge>
        <span className="ml-auto">{p.missingKey ? <Button disabled>Start run</Button> : <StartRunButton p={p} />}</span>
      </header>
      <p>{p.description}</p>
      {p.missingKey && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {p.missingKey} <Link href="/settings" className="underline">Open Settings</Link> to finish setup before starting a run.
        </p>
      )}

      <Card>
        <CardHeader><CardTitle className="text-xl">Steps</CardTitle></CardHeader>
        <CardContent>
          <ol className="flex flex-col">
            {p.steps.map((s, i) => (
              <li key={s} className="flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
                <span className="grid size-6 shrink-0 place-items-center rounded-full border text-xs" aria-hidden>{i + 1}</span>
                <span className="font-medium">{cap(s)}</span>
                {isGate(s) && <Badge className="bg-accent text-accent-foreground"><ShieldCheck /> Waits for you</Badge>}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted-foreground">The run pauses at each step marked &ldquo;Waits for you&rdquo; until you approve or reject with a note.</p>
        </CardContent>
      </Card>

      <div className="grid items-start gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-xl">Input</CardTitle></CardHeader>
          <CardContent>
            <ul>
              {p.fields.map((f) => (
                <li key={f.name} className="border-t py-3 first:border-t-0 first:pt-0">
                  <div className="flex items-center gap-2"><span className="font-medium">{f.label}</span><span className="text-xs text-muted-foreground">{typeLabel[f.type]}{f.required ? " · required" : ""}</span></div>
                  <div className="text-sm text-muted-foreground">{f.help}</div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-xl">Budget</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            <div>Default <span className="font-medium">${p.budget.default.toFixed(2)}</span> per run</div>
            <div>Maximum <span className="font-medium">${p.budget.max.toFixed(2)}</span> per run</div>
            <p className="text-muted-foreground">A run stops when it reaches its budget.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-xl">Past runs</CardTitle></CardHeader>
        <CardContent>
          {past.length ? (
            <ul>
              {past.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                  <span className="font-medium">{r.name}</span>
                  <Badge className={runTone[r.status]}>{r.status}</Badge>
                  <span className="ml-auto"><Cost spent={r.spent} budget={r.budget} /></span>
                  {!p.missingKey && runInputs[r.id] && <StartRunButton p={p} initial={runInputs[r.id]} label="Run again" variant="outline" size="sm" />}
                  <span className="w-full text-sm text-muted-foreground">{r.started}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No runs yet. Start one to see it here.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
