// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export const runStatuses = ["Queued", "Running", "Needs your decision", "Done", "Failed", "Cancelled"] as const;
export type RunStatus = (typeof runStatuses)[number];

export type RunRow = {
  id: string; name: string; pipeline: string; workspace: string; status: RunStatus;
  stepsDone: number; stepsTotal: number; spent: number; budget: number; started: string;
};

export const runs: RunRow[] = [
  { id: "run-1", name: "Home server tour", pipeline: "Footage to edit package", workspace: "YouTube", status: "Needs your decision", stepsDone: 2, stepsTotal: 5, spent: 0.43, budget: 2, started: "Today, 14:02" },
  { id: "run-2", name: "Why small teams are replacing spreadsheets", pipeline: "Ideas to script", workspace: "YouTube", status: "Running", stepsDone: 3, stepsTotal: 5, spent: 0.85, budget: 1, started: "Today, 09:14" },
  { id: "run-3", name: "Stack recommendation", pipeline: "PRD to tickets", workspace: "Products", status: "Failed", stepsDone: 1, stepsTotal: 5, spent: 0.08, budget: 1.5, started: "Yesterday, 18:12" },
  { id: "run-4", name: "Instagram hooks batch", pipeline: "Ideas to script", workspace: "Instagram", status: "Done", stepsDone: 5, stepsTotal: 5, spent: 0.42, budget: 1, started: "Yesterday, 11:30" },
  { id: "run-5", name: "Weekly idea scan", pipeline: "Ideas to script", workspace: "YouTube", status: "Cancelled", stepsDone: 1, stepsTotal: 5, spent: 0.05, budget: 1, started: "Nov 10, 11:00" },
  { id: "run-6", name: "Launch clips cut", pipeline: "Footage to edit package", workspace: "Instagram", status: "Queued", stepsDone: 0, stepsTotal: 5, spent: 0, budget: 2, started: "Waiting to start" },
];

export const monthlyBudget = 50;
