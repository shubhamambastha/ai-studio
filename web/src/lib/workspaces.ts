"use client";

import { useApi, useLive } from "@/lib/use-api";

// Matches GET /workspaces (docs/api.md).
export type WorkspaceSummary = { id: string; kind: "youtube" | "instagram" | "product"; title: string; runningRuns: number; pendingApprovals: number };

export const workspaceHref: Record<WorkspaceSummary["kind"], string> = { youtube: "/youtube", instagram: "/instagram", product: "/product-studio" };

export const useWorkspaces = () => useApi<WorkspaceSummary[]>("/workspaces");

/** Decisions waiting across every workspace. Undefined until the API has answered, so no number shows rather than a wrong one. */
export function usePendingApprovals(): number | undefined {
  const { data } = useLive(useWorkspaces());
  return data?.reduce((n, w) => n + w.pendingApprovals, 0);
}
