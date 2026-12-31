"use client";

import { approvalAbout, approvalTitle, usePendingApprovalList } from "@/lib/approvals";
import { runTitle, useRuns } from "@/lib/runs";
import { useLive } from "@/lib/use-api";

// The bell lists approvals waiting for the owner and runs that failed, as docs/ui-screens.md describes.
export type Notice = { id: string; text: string; href: string; kind: "approval" | "failure" };

/** `ready` is false until both lists have answered, so "all caught up" is never said on a guess. */
export function useNotices(): { items: Notice[]; ready: boolean; failed: boolean } {
  const approvals = useLive(usePendingApprovalList());
  const runs = useLive(useRuns("&status=failed"));
  const items = [
    ...(approvals.data ?? []).map((a): Notice => ({ id: `a-${a.id}`, text: `${approvalTitle(a)} for ${approvalAbout(a)}, waiting for you`, href: `/runs/${a.runId}`, kind: "approval" })),
    ...(runs.data?.items ?? []).map((r): Notice => ({ id: `r-${r.id}`, text: `${runTitle(r)} failed`, href: `/runs/${r.id}`, kind: "failure" })),
  ];
  return { items, ready: !!approvals.data && !!runs.data, failed: !!(approvals.error || runs.error) };
}
