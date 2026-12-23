"use client";

import { useApi } from "@/lib/use-api";

// GET /approvals list items (docs/api.md). A gate's preview points at the artifact it reviews; a ClickUp approval's
// preview is the exact task list (worker/src/pipeline.ts).
export type Approval = {
  id: string; runId: string; workspaceTitle: string; pipelineName: string; runInput: Record<string, unknown>;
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

/** The inbox, oldest first (the API's order). */
export const usePendingApprovalList = () => useApi<Approval[]>("/approvals?status=pending");
