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
