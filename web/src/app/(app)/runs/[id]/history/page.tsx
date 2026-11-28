import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/copy-button";
import { runTone } from "@/lib/format";
import { executions, historyRunIds } from "@/lib/mock-executions";
import { runs } from "@/lib/mock-runs";

export const instant = false;
export const generateStaticParams = () => historyRunIds.map((id) => ({ id }));

const sec = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`);
const usd = (n: number) => `$${n.toFixed(n < 1 && n > 0 && n < 0.1 ? 3 : 2)}`;
const th = "pb-1 pr-3 text-left font-medium text-muted-foreground";

export default async function HistoryPage({ params }: PageProps<"/runs/[id]/history">) {
  const { id } = await params;
  const run = runs.find((r) => r.id === id);
  const list = executions[id];
  if (!run || !list) notFound();

  const calls = list.flatMap((x) => x.modelCalls);
  const tokensIn = calls.reduce((n, c) => n + c.tokensIn, 0);
  const tokensOut = calls.reduce((n, c) => n + c.tokensOut, 0);
  const cost = calls.reduce((n, c) => n + c.costUsd, 0);
  const byProvider = [...calls.reduce((m, c) => m.set(c.provider, (m.get(c.provider) ?? 0) + c.costUsd), new Map<string, number>())];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href="/workflows" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Workflows</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">Execution history</h1>
        <span className="font-medium">{run.name}</span>
        <Badge className={runTone[run.status]}>{run.status}</Badge>
        <span className="ml-auto"><CopyButton text={run.id} label="Copy run ID" /></span>
      </header>

      {!list.length ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">No executions yet. This run is {run.status.toLowerCase()}.</CardContent></Card>
      ) : (
        <>
          <Card>
            <CardHeader><CardTitle className="text-xl">Totals</CardTitle></CardHeader>
            <CardContent className="grid gap-6 sm:grid-cols-3">
              <div><div className="text-sm text-muted-foreground">Tokens</div><div className="text-2xl font-semibold">{(tokensIn + tokensOut).toLocaleString("en-US")}</div><div className="text-sm text-muted-foreground">{tokensIn.toLocaleString("en-US")} in · {tokensOut.toLocaleString("en-US")} out</div></div>
              <div><div className="text-sm text-muted-foreground">Cost</div><div className="text-2xl font-semibold">{usd(cost)}</div><div className="text-sm text-muted-foreground">of ${run.budget.toFixed(2)} budget</div></div>
              <div><div className="text-sm text-muted-foreground">By provider</div>
                <ul className="text-sm">{byProvider.map(([p, c]) => <li key={p}>{p}: {usd(c)}</li>)}</ul></div>
            </CardContent>
          </Card>

          <ol className="flex flex-col gap-3">
            {list.map((x) => {
              const xCost = x.modelCalls.reduce((n, c) => n + c.costUsd, 0);
              return (
                <li key={x.id}>
                  <Card><CardContent>
                    <details open={x.status === "Failed"}>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-ring">
                        <span className="font-medium">{x.step}</span>
                        <span className="text-sm text-muted-foreground">{x.agent}</span>
                        <Badge className={x.status === "Failed" ? "bg-destructive/15 text-destructive" : "bg-secondary text-secondary-foreground"}>{x.status}</Badge>
                        {x.retries > 0 && <span className="text-sm text-muted-foreground">{x.retries} {x.retries === 1 ? "retry" : "retries"}</span>}
                        <span className="ml-auto text-sm text-muted-foreground">{sec(x.durationMs)} · {usd(xCost)}</span>
                      </summary>

                      <div className="mt-4 flex flex-col gap-4 text-sm">
                        {x.error && (
                          <div role="alert" className="rounded-lg bg-destructive/10 p-3">
                            <p className="font-medium text-destructive">{x.error.summary}</p>
                            <details className="mt-1"><summary className="cursor-pointer text-muted-foreground">Show details</summary><p className="mt-1">{x.error.details}</p></details>
                          </div>
                        )}
                        <p className="text-muted-foreground">Prompt: <code>{x.promptHash}</code> · {x.promptBytes.toLocaleString("en-US")} bytes. The text isn&apos;t stored here.</p>

                        <div className="overflow-x-auto">
                          <h3 className="mb-1 font-medium">Model calls</h3>
                          <table className="w-full min-w-[560px]">
                            <thead><tr>{["Provider / model", "Tokens in / out", "Cost", "Latency", "Result"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                            <tbody>
                              {x.modelCalls.map((c, i) => (
                                <tr key={i} className="border-t">
                                  <td className="py-2 pr-3">{c.provider} · {c.model}</td>
                                  <td className="pr-3">{c.tokensIn.toLocaleString("en-US")} / {c.tokensOut.toLocaleString("en-US")}</td>
                                  <td className="pr-3">{usd(c.costUsd)}</td>
                                  <td className="pr-3">{sec(c.latencyMs)}</td>
                                  <td><Badge className={c.ok ? "bg-secondary text-secondary-foreground" : "bg-destructive/15 text-destructive"}>{c.ok ? "OK" : c.error ?? "Failed"}</Badge></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="overflow-x-auto">
                          <h3 className="mb-1 font-medium">Tool calls</h3>
                          {x.toolCalls.length ? (
                            <table className="w-full min-w-[560px]">
                              <thead><tr>{["Tool", "Input (redacted)", "Output", "Duration"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                              <tbody>
                                {x.toolCalls.map((t, i) => (
                                  <tr key={i} className="border-t"><td className="py-2 pr-3">{t.name}</td><td className="pr-3 font-mono text-xs">{t.input}</td><td className="pr-3">{t.output}</td><td>{sec(t.durationMs)}</td></tr>
                                ))}
                              </tbody>
                            </table>
                          ) : <p className="text-muted-foreground">No tool calls.</p>}
                        </div>

                        {x.artifactId && <Link href={`/artifacts/${x.artifactId}`} className="font-medium underline underline-offset-4">Open the artifact this step produced</Link>}
                      </div>
                    </details>
                  </CardContent></Card>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
