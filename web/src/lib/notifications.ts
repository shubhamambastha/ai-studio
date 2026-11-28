// Static data for the Step 1 shell. Replaced by the API client in Step 2.
// The bell lists new approvals and failures, as docs/ui-screens.md describes.
import { approvals } from "@/lib/mock";
import { runs } from "@/lib/mock-runs";

export type Notice = { id: string; text: string; href: string; kind: "approval" | "failure" };

export const notices: Notice[] = [
  ...approvals.map((a): Notice => ({ id: `n-${a.id}`, text: `${a.title}, waiting for you`, href: a.runId ? `/runs/${a.runId}` : "/approvals", kind: "approval" })),
  ...runs.filter((r) => r.status === "Failed").map((r): Notice => ({ id: `n-${r.id}`, text: `${r.name} failed`, href: `/runs/${r.id}/history`, kind: "failure" })),
];
