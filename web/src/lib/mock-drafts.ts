// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export const draftKinds = ["Hook", "Caption", "Reel draft"] as const;
export type DraftKind = (typeof draftKinds)[number];
// Nothing is published by the app. "Published" means you posted it yourself and marked it.
export const draftStatuses = ["Needs review", "Approved", "Published"] as const;
export type DraftStatus = (typeof draftStatuses)[number];

export type Draft = { id: string; kind: DraftKind; text: string; source: string; daysAgo: number; status: DraftStatus; artifactId?: string };

export const drafts: Draft[] = [
  { id: "d1", kind: "Hook", text: "Your most important process lives in a spreadsheet nobody dares to touch.", source: "Why small teams are replacing spreadsheets", daysAgo: 0, status: "Needs review", artifactId: "ar1" },
  { id: "d2", kind: "Hook", text: "One wrong cell. Six months of wrong numbers.", source: "Why small teams are replacing spreadsheets", daysAgo: 0, status: "Approved", artifactId: "ar1" },
  { id: "d3", kind: "Caption", text: "Spreadsheets break quietly. Here is the three-step swap small teams are using instead: one source of truth, one workflow, one approval before anything ships.\n\nSave this for your next process review.", source: "Why small teams are replacing spreadsheets", daysAgo: 1, status: "Approved", artifactId: "ar1" },
  { id: "d4", kind: "Reel draft", text: "0:00 Hook (on screen): \"One wrong cell. Six months of wrong numbers.\"\n0:04 Show the spreadsheet, zoom on a cell.\n0:10 Voiceover: why errors stay hidden.\n0:20 Cut to the workflow with an approval step.\n0:28 CTA: \"Map one spreadsheet this week.\"", source: "Why small teams are replacing spreadsheets", daysAgo: 1, status: "Needs review", artifactId: "ar1" },
  { id: "d5", kind: "Caption", text: "Self-hosting your studio in a weekend: what I set up first, and what I skipped.", source: "Weekly video ideas", daysAgo: 9, status: "Published", artifactId: "ar3" },
];
