import type { RunStatus } from "@/lib/mock-runs";

export const when = (d: number) => (d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`);

// Status label colours. The label text always shows too, so colour is never the only signal.
export const runTone: Record<RunStatus, string> = {
  Queued: "bg-muted text-muted-foreground",
  Running: "bg-primary/15 text-primary",
  "Needs your decision": "bg-accent text-accent-foreground",
  Done: "bg-secondary text-secondary-foreground",
  Failed: "bg-destructive/15 text-destructive",
  Cancelled: "bg-muted text-muted-foreground",
};
