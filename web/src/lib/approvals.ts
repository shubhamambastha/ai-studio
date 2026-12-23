"use client";

import type { RunStatus } from "@/lib/runs";
import { useApi, useLive } from "@/lib/use-api";

// GET /approvals list items (docs/api.md). A gate's preview points at the artifact it reviews; a ClickUp approval's
// preview is the exact task list (worker/src/pipeline.ts).
export type Approval = {
  id: string; runId: string; runStatus: RunStatus; workspaceId: string; workspaceTitle: string; pipelineName: string; runInput: Record<string, unknown>;
  requestedAction: string; createdAt: string;
};

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const isExternal = (a: Pick<Approval, "requestedAction">) => a.requestedAction === "clickup.create_tasks";
export const approvalTitle = (a: Pick<Approval, "requestedAction">) =>
  isExternal(a) ? "Create ClickUp tasks" : cap(a.requestedAction.replace(/^gate_/, "").replace(/:forced_choice$/, "").replaceAll("_", " "));
/** What the run is about, from its input. */
export const approvalAbout = (a: Approval) => {
  const about = a.runInput.topic ?? a.runInput.idea;
  return typeof about === "string" ? about : a.pipelineName;
};
export const hoursSince = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / 3_600_000));

const FINISHED: RunStatus[] = ["done", "failed", "cancelled"];

/**
 * The inbox, oldest first (the API's order). A run cancelled at a gate leaves its approval pending for good, and the API
 * refuses a decision on it (RUN_NOT_ACTIVE), so those are left out. Every count of waiting decisions comes from here:
 * GET /workspaces counts the dead ones too.
 */
export function usePendingApprovalList() {
  const r = useApi<Approval[]>("/approvals?status=pending&limit=200");
  return { ...r, data: r.data?.filter((a) => !FINISHED.includes(a.runStatus)) };
}

/** How many decisions wait. Undefined until the API has answered, so no number shows rather than a wrong one. */
export const usePendingApprovals = () => useLive(usePendingApprovalList()).data?.length;
