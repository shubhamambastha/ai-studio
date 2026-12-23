"use client";

import { approvalAbout, approvalTitle, usePendingApprovalList } from "@/lib/approvals";
import { runTitle, useRuns } from "@/lib/runs";
import { useLive } from "@/lib/use-api";

// The bell lists approvals waiting for the owner and runs that failed, as docs/ui-screens.md describes.
export type Notice = { id: string; text: string; href: string; kind: "approval" | "failure" };

export function useNotices(): Notice[] {
  const approvals = useLive(usePendingApprovalList()).data ?? [];
  const failed = useLive(useRuns("&status=failed")).data?.items ?? [];
  return [
    ...approvals.map((a): Notice => ({ id: `a-${a.id}`, text: `${approvalTitle(a)} for ${approvalAbout(a)}, waiting for you`, href: `/runs/${a.runId}`, kind: "approval" })),
    ...failed.map((r): Notice => ({ id: `r-${r.id}`, text: `${runTitle(r)} failed`, href: `/runs/${r.id}`, kind: "failure" })),
  ];
}
