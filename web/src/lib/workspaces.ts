"use client";

import { useApi } from "@/lib/use-api";

// Matches GET /workspaces (docs/api.md). For decisions waiting, use lib/approvals.ts: `pendingApprovals` also counts those of cancelled runs.
export type WorkspaceSummary = { id: string; kind: "youtube" | "instagram" | "product"; title: string; runningRuns: number; pendingApprovals: number };

export const workspaceHref: Record<WorkspaceSummary["kind"], string> = { youtube: "/youtube", instagram: "/instagram", product: "/product-studio" };

export const useWorkspaces = () => useApi<WorkspaceSummary[]>("/workspaces");
