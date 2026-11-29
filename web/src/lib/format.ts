import type { RunStatus } from "@/lib/mock-runs";

export const when = (d: number) => (d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`);

// Status label colours. The label text always shows too, so colour is never the only signal.
export const runTone: Record<RunStatus, string> = {
  Queued: "bg-muted text-muted-foreground",
  Running: "bg-primary/15 text-[#005A8A] dark:text-primary",
  "Needs your decision": "bg-accent text-accent-foreground",
  Done: "bg-secondary text-secondary-foreground",
  Failed: "bg-destructive/15 text-destructive",
  Cancelled: "bg-muted text-muted-foreground",
};

export function bytes(n: number) {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n >= 10 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
}

export const age = (hours: number) => (hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`);
