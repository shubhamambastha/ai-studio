import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PipelinesList } from "@/components/pipelines-list";
import { runTone as tone } from "@/lib/format";
import { when } from "@/lib/format";
import { artifacts } from "@/lib/mock-artifacts";
import { memories } from "@/lib/mock-memory";
import { runs } from "@/lib/mock-runs";

const more = "text-sm font-medium underline-offset-4 hover:underline";
// The mock data's workspace names, as the API's workspace kinds. Pipelines come from the API.
const kindOf = { YouTube: "youtube", Instagram: "instagram", Products: "product" } as const;

// One workspace's home: its pipelines, recent runs, artifacts and brand summary.
// `workspace` is the name used in the mock data ("Products", "YouTube", "Instagram"), or several for a group.
export function WorkspaceHome({ title, workspace, blurb, intro }: { title: string; workspace: string | string[]; blurb: string; intro?: React.ReactNode }) {
  const names = Array.isArray(workspace) ? workspace : [workspace];
  const mine = (w: string) => names.includes(w);
  const myRuns = runs.filter((r) => mine(r.workspace)).slice(0, 3);
  const myArtifacts = artifacts.filter((a) => mine(a.workspace)).slice(0, 3);
  const brand = memories.filter((m) => mine(m.workspace) && m.kind === "Brand");

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{blurb}</p>
      </header>

      {intro}

      <section aria-labelledby="ws-pipelines" className="flex flex-col gap-3">
        <h2 id="ws-pipelines" className="text-xl font-semibold">Pipelines</h2>
        <PipelinesList kinds={names.map((n) => kindOf[n as keyof typeof kindOf])} />
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle className="text-xl">Recent runs</CardTitle>
            <Link href="/workflows" className={more}>View all →</Link>
          </CardHeader>
          <CardContent>
            {myRuns.length ? (
              <ul>
                {myRuns.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                    <span className="font-medium">{r.name}</span>
                    <Badge className={tone[r.status]}>{r.status}</Badge>
                    <span className="w-full text-sm text-muted-foreground">{r.pipeline} · {r.started}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No runs yet. Start a pipeline above to make your first one.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle className="text-xl">Artifacts</CardTitle>
            <Link href="/artifacts" className={more}>Open artifacts →</Link>
          </CardHeader>
          <CardContent>
            {myArtifacts.length ? (
              <ul>
                {myArtifacts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2 border-t py-3 first:border-t-0 first:pt-0">
                    <Badge className="bg-secondary text-secondary-foreground">{a.kind}</Badge>
                    <Link href={`/artifacts/${a.id}`} className="font-medium underline-offset-4 hover:underline">{a.title}</Link>
                    <span className="ml-auto text-sm text-muted-foreground">{when(a.daysAgo)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Artifacts appear here after a run.</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle className="text-xl">Brand</CardTitle>
          <Button variant="outline" nativeButton={false} render={<Link href="/memory" />}>Open brand memory</Button>
        </CardHeader>
        <CardContent>
          {brand.length ? (
            <ul className="list-disc pl-6">{brand.slice(0, 2).map((m) => <li key={m.id}>{names.length > 1 && <span className="text-muted-foreground">{m.workspace}: </span>}{m.text}</li>)}</ul>
          ) : <p className="text-sm text-muted-foreground">No brand memory yet. Add voice and tone rules so agents follow them.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
