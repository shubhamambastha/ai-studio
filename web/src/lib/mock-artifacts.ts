// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export type Artifact = {
  id: string; kind: "Script" | "PRD" | "Idea list"; title: string; workspace: string; run: string; daysAgo: number;
  markdown: string; sources: { label: string; url: string }[];
};

export const artifacts: Artifact[] = [
  {
    id: "ar1", kind: "Script", title: "Why small teams are replacing spreadsheets", workspace: "YouTube", run: "Ideas to script", daysAgo: 0,
    sources: [
      { label: "Workflow tools survey 2026", url: "https://example.com/survey" },
      { label: "Spreadsheet error rates study", url: "https://example.com/study" },
    ],
    markdown: `## Hook
Your team's most important process probably lives in a spreadsheet nobody dares to touch.

## The problem
Spreadsheets break quietly. One wrong cell, and nobody notices for months.

## What teams do instead
- Move the process into a small workflow tool
- Keep one source of truth
- Add an approval step before anything ships

## Call to action
Pick one spreadsheet this week and map it as a workflow.`,
  },
  {
    id: "ar2", kind: "PRD", title: "AI Studio MVP", workspace: "Products", run: "PRD to tickets", daysAgo: 1,
    sources: [{ label: "Competitor scan", url: "https://example.com/scan" }],
    markdown: `# AI Studio MVP

## Goal
One place to plan, approve and deliver content and product work.

## User stories
1. As the owner, I see everything waiting for my decision.
2. As the owner, I reject a step with a note and it reruns.

## Out of scope
Publishing to social platforms.`,
  },
  {
    id: "ar3", kind: "Idea list", title: "Weekly video ideas", workspace: "YouTube", run: "Weekly ideas", daysAgo: 9,
    sources: [],
    markdown: `## Ranked ideas
1. **Self-hosting your studio in a weekend**
2. **Why small teams are replacing spreadsheets**
3. **A home server tour**`,
  },
];
