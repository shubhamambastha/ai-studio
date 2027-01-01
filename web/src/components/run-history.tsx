"use client";

import { BackLink } from "@/components/nav-links";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/copy-button";
import { LoadError } from "@/components/load-state";
import { modelCalls, usd } from "@/components/model-status";
import { NotFoundCard } from "@/components/not-found-card";
import { PageSkeleton } from "@/components/page-skeleton";
import { StatusBadge } from "@/components/runs-list";
import { runTitle, type Run, type StepStatus } from "@/lib/runs";
import { useApi } from "@/lib/use-api";

// GET /executions?runId= (docs/api.md): each step with its model and tool calls. Prompts are never stored, only a hash and a size.
type ModelCall = { id: string; provider: string; model: string; inputTokens: number; outputTokens: number; costUsd: string; latencyMs: number | null; status: "ok" | "error"; errorClass: string | null; promptHash: string | null; promptChars: number | null };
type ToolCall = { id: string; toolName: string; inputRedacted: unknown; outputSummary: string | null; status: string; error: string | null; durationMs: number | null };
type Execution = { id: string; name: string; agentName: string | null; status: StepStatus; attempts: number; costUsd: string; error: string | null; durationMs: number | null; modelCalls: ModelCall[]; toolCalls: ToolCall[] };
type Sums = { calls: number; inputTokens: number; outputTokens: number; costUsd: string; errors: number };
type History = { executions: Execution[]; totals: Sums & { byProvider: (Sums & { provider: string })[] } };

const sec = (ms: number | null) => (ms == null ? "–" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`);
const n = (x: number) => x.toLocaleString("en-US");
const human = (name: string) => { const s = name.replaceAll("_", " "); return s[0].toUpperCase() + s.slice(1); };
const th = "pb-2 pr-4 text-left font-semibold text-muted-foreground";

export function RunHistory({ id }: { id: string }) {
  const run = useApi<Run>(`/runs/${id}`);
  const h = useApi<History>(`/executions?runId=${id}`);
  const error = run.error ?? h.error;
  if (error?.status === 404) return <NotFoundCard />;
  if (error) return <LoadError what="execution history" error={error} reload={() => { run.reload(); h.reload(); }} />;
  if (!run.data || !h.data) return <PageSkeleton variant="detail" />;
  const { executions, totals } = h.data;
  const r = run.data;

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <BackLink href={`/runs/${id}`}>Run</BackLink>
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-title">Execution history</h1>
          <span className="font-semibold">{runTitle(r)}</span>
          <StatusBadge s={r.status} />
          <span className="ml-auto"><CopyButton text={r.id} label="Copy run ID" /></span>
        </div>
      </header>

      {!executions.length ? (
        <Card><CardContent className="py-12 text-center text-muted-foreground">No executions yet. Steps show here once the run starts them.</CardContent></Card>
      ) : (
        <>
          <Card>
            <CardHeader><CardTitle>Totals</CardTitle></CardHeader>
            <CardContent className="grid gap-6 sm:grid-cols-3">
              <div><div className="text-body text-muted-foreground">Tokens</div><div className="text-headline">{n(totals.inputTokens + totals.outputTokens)}</div><div className="text-body text-muted-foreground">{n(totals.inputTokens)} in · {n(totals.outputTokens)} out</div></div>
              <div><div className="text-body text-muted-foreground">Cost</div><div className="text-headline">{usd(Number(totals.costUsd))}</div><div className="text-body text-muted-foreground">of {usd(Number(r.budgetUsd))} budget · {modelCalls(totals.calls)}</div></div>
              <div><div className="text-body text-muted-foreground">By provider</div>
                <ul className="text-body">{totals.byProvider.map((p) => <li key={p.provider}>{p.provider}: {usd(Number(p.costUsd))}</li>)}</ul></div>
            </CardContent>
          </Card>

          <ol className="flex flex-col gap-4">
            {executions.map((x) => (
              <li key={x.id}>
                <Card><CardContent>
                  <details open={x.status === "failed"}>
                    <summary className="tap flex cursor-pointer flex-wrap items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-ring">
                      <span className="font-semibold">{human(x.name)}</span>
                      {x.agentName && x.agentName.toLowerCase() !== human(x.name).toLowerCase() && <span className="text-body text-muted-foreground">{x.agentName}</span>}
                      <StatusBadge s={x.status} />
                      {x.attempts > 1 && <span className="text-body text-muted-foreground">{x.attempts} attempts</span>}
                      <span className="ml-auto text-body text-muted-foreground">{sec(x.durationMs)} · {usd(Number(x.costUsd))}</span>
                    </summary>

                    <div className="mt-4 flex flex-col gap-4 text-body">
                      {x.error && <p role="alert" className="rounded-lg bg-destructive/10 p-4 text-destructive">{x.error}</p>}
                      <div className="overflow-x-auto">
                        <h3 className="mb-2 font-semibold">Model calls</h3>
                        {x.modelCalls.length ? (
                          <table className="w-full min-w-[640px]">
                            <thead><tr>{["Provider / model", "Tokens in / out", "Cost", "Latency", "Prompt", "Result"].map((t) => <th key={t} className={th}>{t}</th>)}</tr></thead>
                            <tbody>
                              {x.modelCalls.map((c) => (
                                <tr key={c.id} className="border-t">
                                  <td className="py-2 pr-4">{c.provider} · {c.model}</td>
                                  <td className="pr-4">{n(c.inputTokens)} / {n(c.outputTokens)}</td>
                                  <td className="pr-4">{usd(Number(c.costUsd))}</td>
                                  <td className="pr-4">{sec(c.latencyMs)}</td>
                                  <td className="pr-4 text-muted-foreground">{c.promptChars != null ? `${n(c.promptChars)} chars` : "–"}</td>
                                  <td><Badge className={c.status === "ok" ? "bg-secondary text-secondary-foreground" : "bg-destructive/15 text-destructive"}>{c.status === "ok" ? "OK" : c.errorClass ?? "Failed"}</Badge></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : <p className="text-muted-foreground">No model calls.</p>}
                      </div>
                      <div className="overflow-x-auto">
                        <h3 className="mb-2 font-semibold">Tool calls</h3>
                        {x.toolCalls.length ? (
                          <table className="w-full min-w-[560px]">
                            <thead><tr>{["Tool", "Input (redacted)", "Output", "Duration"].map((t) => <th key={t} className={th}>{t}</th>)}</tr></thead>
                            <tbody>
                              {x.toolCalls.map((t) => (
                                <tr key={t.id} className="border-t">
                                  <td className="py-2 pr-4">{t.toolName}</td>
                                  <td className="max-w-xs truncate pr-4 text-caption">{JSON.stringify(t.inputRedacted)}</td>
                                  <td className="pr-4">{t.error ?? t.outputSummary ?? "–"}</td>
                                  <td>{sec(t.durationMs)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : <p className="text-muted-foreground">No tool calls.</p>}
                      </div>
                    </div>
                  </details>
                </CardContent></Card>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
