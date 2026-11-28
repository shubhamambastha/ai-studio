// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export const stats = [
  { label: "Active workflows", value: "3" },
  { label: "Awaiting your review", value: "2" },
  { label: "Drafts this week", value: "8" },
  { label: "Spend this month", value: "$18", sub: "/ $50" },
];

export const steps = [
  { label: "Idea submitted", state: "done" },
  { label: "Research complete", state: "done" },
  { label: "Script draft", state: "current" },
  { label: "Your review", state: "todo" },
] as const;

export type Status = "In progress" | "Completed" | "Failed" | "Queued";

export const projects: { name: string; sub: string; workspace: string; status: Status; progress: number; updated: string }[] = [
  { name: "Creator workflow", sub: "YouTube content automation", workspace: "Content Studio", status: "In progress", progress: 70, updated: "Today, 9:14 AM" },
  { name: "AI Studio MVP", sub: "Core studio and workflow engine", workspace: "Product Studio", status: "Completed", progress: 100, updated: "Yesterday" },
  { name: "Instagram launch clips", sub: "Short-form clips for launch", workspace: "Content Studio", status: "In progress", progress: 40, updated: "Jan 20" },
];

export type StepState = "done" | "waiting" | "running" | "queued";
export type RunStep = { id: string; name: string; state: StepState; duration?: string; cost?: string; detail: string };

export const run = {
  id: "run-1",
  name: "Home server tour",
  workspace: "YouTube",
  startedAt: "14:02",
  spent: 0.61,
  budget: 2.0,
  gate: { title: "Approve rough cut", summary: "12 clips, 08:41 total, with transcript excerpts" },
  steps: [
    { id: "s1", name: "Transcribe footage", state: "done", duration: "2m", cost: "$0.12", detail: "1 model call · 0 tool calls · 0 retries" },
    { id: "s2", name: "Draft cut plan", state: "done", duration: "1m", cost: "$0.31", detail: "2 model calls · 3 tool calls · 0 retries" },
    { id: "s3", name: "Approve rough cut", state: "waiting", detail: "Waiting for your decision" },
    { id: "s4", name: "Render with brand template", state: "queued", detail: "Starts after approval" },
    { id: "s5", name: "Upload to Drive", state: "queued", detail: "Starts after render" },
  ] satisfies RunStep[],
};
