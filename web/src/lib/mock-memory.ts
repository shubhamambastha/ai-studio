// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export const kinds = ["Brand", "Facts", "Feedback", "Decisions"] as const;
export type Kind = (typeof kinds)[number];

export const kindHelp: Record<Kind, string> = {
  Brand: "Voice, tone and visual rules the agents should follow.",
  Facts: "Things that are true about you, your audience or your products.",
  Feedback: "What you liked or rejected, so it is not repeated.",
  Decisions: "Choices you made, with the reason.",
};

export type Memory = { id: string; workspace: string; kind: Kind; text: string; daysAgo: number; artifactId?: string };

export const workspaces = ["YouTube", "Instagram", "Products"];

export const memories: Memory[] = [
  { id: "m1", workspace: "YouTube", kind: "Brand", text: "Calm, practical tone. No hype words. Short sentences.", daysAgo: 30 },
  { id: "m2", workspace: "YouTube", kind: "Facts", text: "The audience is small-team owners who run their own tools.", daysAgo: 12 },
  { id: "m3", workspace: "YouTube", kind: "Feedback", text: "Rejected the first intro because it opened with a question.", daysAgo: 0, artifactId: "ar1" },
  { id: "m4", workspace: "YouTube", kind: "Decisions", text: "Videos stay under 10 minutes. Reason: retention drops after that.", daysAgo: 5 },
  { id: "m5", workspace: "Products", kind: "Decisions", text: "Next.js UI, NestJS API, Postgres. Reason: one language end to end.", daysAgo: 1, artifactId: "ar2" },
  { id: "m7", workspace: "Products", kind: "Brand", text: "Plain product language. No jargon. Say what it does, then why it matters.", daysAgo: 40 },
  { id: "m6", workspace: "Products", kind: "Facts", text: "Single owner. Runs on a home server over Tailscale.", daysAgo: 20 },
];
