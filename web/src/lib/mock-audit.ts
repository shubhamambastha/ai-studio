// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export type AuditEvent = { id: string; time: string; daysAgo: number; action: string; target: string; outcome: "Succeeded" | "Failed" | "Approved" | "Rejected" };

export const audit: AuditEvent[] = [
  { id: "e1", time: "2026-11-29 14:21", daysAgo: 0, action: "Approval decision", target: "Home server tour: Approve rough cut", outcome: "Rejected" },
  { id: "e2", time: "2026-11-29 14:02", daysAgo: 0, action: "Run started", target: "Home server tour", outcome: "Succeeded" },
  { id: "e3", time: "2026-11-28 18:40", daysAgo: 1, action: "External action", target: "ClickUp: create 6 tickets", outcome: "Failed" },
  { id: "e4", time: "2026-11-28 18:12", daysAgo: 1, action: "Approval decision", target: "PRD to tickets: Create tickets", outcome: "Approved" },
  { id: "e5", time: "2026-11-27 09:30", daysAgo: 2, action: "Memory deleted", target: "YouTube: Brand note", outcome: "Succeeded" },
  { id: "e6", time: "2026-11-24 16:05", daysAgo: 5, action: "Agent changed", target: "Caption drafter: disabled", outcome: "Succeeded" },
  { id: "e7", time: "2026-11-10 11:00", daysAgo: 19, action: "Run cancelled", target: "Weekly idea scan", outcome: "Succeeded" },
];
