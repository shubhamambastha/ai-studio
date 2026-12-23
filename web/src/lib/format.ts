import type { StepStatus } from "@/lib/runs";

export const when = (d: number) => (d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`);

// Status label colours. The label text always shows too, so colour is never the only signal.
export const runTone: Record<StepStatus, string> = {
  queued: "bg-muted text-muted-foreground",
  running: "bg-primary/15 text-[#005A8A] dark:text-primary",
  waiting_approval: "bg-accent text-accent-foreground",
  done: "bg-secondary text-secondary-foreground",
  failed: "bg-destructive/15 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
  skipped: "bg-muted text-muted-foreground",
};

export function bytes(n: number) {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n >= 10 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
}

export const age = (hours: number) => (hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`);

/** Local midnight `days` ago, for the API's `from` filters. Midnight, so the query is the same on every render. */
export function midnight(days: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.toISOString();
}
