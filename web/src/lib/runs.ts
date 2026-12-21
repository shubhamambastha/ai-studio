"use client";

import { useApi } from "@/lib/use-api";

// GET /runs list items and GET /runs/:id (docs/api.md, api/src/runs/runs.repository.ts). Money is a decimal string.
export type RunStatus = "queued" | "running" | "waiting_approval" | "done" | "failed" | "cancelled";
export type StepStatus = RunStatus | "skipped";
export type RunSummary = {
  id: string; workspaceId: string; pipelineName: string; pipelineTitle: string | null; status: RunStatus; input: Record<string, unknown>;
  budgetUsd: string; spentUsd: string; cancelRequested: boolean; error: string | null; createdAt: string;
};
export type Step = { id: string; name: string; status: StepStatus; attempts: number; model: string | null; inputTokens: number; outputTokens: number; costUsd: string; error: string | null };
export type Run = RunSummary & {
  steps: Step[];
  approvals: { id: string; requestedAction: string; decision: string; createdAt: string }[];
  totals: { modelCalls: number; toolCalls: number; inputTokens: number; outputTokens: number };
};

export const runStatuses: RunStatus[] = ["queued", "running", "waiting_approval", "done", "failed", "cancelled"];
export const statusLabel: Record<StepStatus, string> = {
  queued: "Queued", running: "Running", waiting_approval: "Needs your decision", done: "Done", failed: "Failed", cancelled: "Cancelled", skipped: "Skipped",
};

/** What the run is about: the topic or idea it was started with, else its pipeline. */
export function runTitle(r: RunSummary) {
  const about = r.input.topic ?? r.input.idea;
  return typeof about === "string" ? about : r.pipelineTitle ?? r.pipelineName;
}

// ponytail: the newest 200 runs (the API's page limit). Add "Load more" with nextCursor when there are more.
export const useRuns = (query = "") => useApi<{ items: RunSummary[]; nextCursor: string | null }>(`/runs?limit=200${query}`);
