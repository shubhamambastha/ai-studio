// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export type StepState = "done" | "waiting" | "running" | "queued" | "failed";
export type RunStep = {
  id: string; name: string; state: StepState; duration?: string; cost?: string; detail: string;
  retries?: number; error?: { summary: string; details: string };
};
export type RunDetail = {
  id: string; name: string; workspace: string; pipeline: string; startedAt: string; spent: number; budget: number;
  gate?: { title: string; summary: string }; steps: RunStep[];
};

const run: RunDetail = {
  id: "run-1",
  name: "Home server tour",
  workspace: "YouTube",
  pipeline: "Footage to edit package",
  startedAt: "14:02",
  spent: 0.43,
  budget: 2.0,
  gate: { title: "Approve rough cut", summary: "12 clips, 08:41 total, with transcript excerpts" },
  steps: [
    { id: "s1", name: "Transcribe footage", state: "done", duration: "2m", cost: "$0.12", detail: "1 model call · 0 tool calls · 0 retries" },
    { id: "s2", name: "Draft cut plan", state: "done", duration: "1m", cost: "$0.31", detail: "2 model calls · 3 tool calls · 0 retries" },
    { id: "s3", name: "Approve rough cut", state: "waiting", detail: "Waiting for your decision" },
    { id: "s4", name: "Render with brand template", state: "queued", detail: "Starts after approval" },
    { id: "s5", name: "Upload to Drive", state: "queued", detail: "Starts after render" },
  ],
};

// A failed run, to show retry. Matches its history on /runs/run-3/history.
const run3: RunDetail = {
  id: "run-3",
  name: "Stack recommendation",
  workspace: "Products",
  pipeline: "PRD to tickets",
  startedAt: "Yesterday, 18:12",
  spent: 0.08,
  budget: 1.5,
  steps: [
    { id: "t1", name: "Research", state: "done", duration: "1m", cost: "$0.08", detail: "1 model call · 1 tool call · 0 retries" },
    {
      id: "t2", name: "Stack pick", state: "failed", duration: "47s", cost: "$0.00", retries: 2, detail: "3 model calls · 0 tool calls · 2 retries",
      error: {
        summary: "The model provider kept rate limiting this step. It was retried 2 times, then stopped. Retry the step in a few minutes.",
        details: "OpenAI responded 429 Too Many Requests on all 3 attempts. Retry-after: 30 s. No output was produced.",
      },
    },
    { id: "t3", name: "Write the PRD", state: "queued", detail: "Starts after the stack pick" },
    { id: "t4", name: "Your approval", state: "queued", detail: "Starts after the PRD" },
    { id: "t5", name: "Create ClickUp tickets", state: "queued", detail: "Starts after approval" },
  ],
};

export const runDetails: Record<string, RunDetail> = { [run.id]: run, [run3.id]: run3 };

export type Approval = {
  id: string; title: string; workspace: string; run: string; step: string;
  kind: "gate" | "external"; waitingHours: number; preview: string[]; runId?: string;
};

export const approvals: Approval[] = [
  { id: "a1", title: "Approve rough cut", workspace: "YouTube", run: "Home server tour", step: "Rough cut", kind: "gate", waitingHours: 2, preview: ["12 clips, 08:41 total", "Intro trimmed to 0:20"], runId: "run-1" },
  { id: "a2", title: "Pick video idea", workspace: "YouTube", run: "Weekly ideas", step: "Idea pick", kind: "gate", waitingHours: 5, preview: ["Why small teams are replacing spreadsheets", "Self-hosting your studio in a weekend"] },
  { id: "a3", title: "Create 6 ClickUp tickets", workspace: "Products", run: "PRD to tickets", step: "Create tickets", kind: "external", waitingHours: 26, preview: ["List: AI Studio MVP", "Login page", "Approvals inbox", "Run detail", "Agents list", "Artifacts viewer", "Memory screen"] },
];

export type Agent = { id: string; name: string; purpose: string; workspace: string; provider: string; model: string; enabled: boolean; lastUsed: string };

export const agents: Agent[] = [
  { id: "ag1", name: "Idea scout", purpose: "Finds and ranks video ideas", workspace: "YouTube", provider: "Anthropic", model: "Claude", enabled: true, lastUsed: "Today" },
  { id: "ag2", name: "Script writer", purpose: "Outline to full script", workspace: "YouTube", provider: "Anthropic", model: "Claude", enabled: true, lastUsed: "Today" },
  { id: "ag3", name: "Caption drafter", purpose: "Captions and hooks for reels", workspace: "Instagram", provider: "OpenAI", model: "GPT", enabled: false, lastUsed: "3 days ago" },
  { id: "ag4", name: "Researcher", purpose: "Market and competitor research", workspace: "Products", provider: "Google", model: "Gemini", enabled: true, lastUsed: "Yesterday" },
  { id: "ag5", name: "PRD writer", purpose: "Research to PRD and user stories", workspace: "Products", provider: "Anthropic", model: "Claude", enabled: true, lastUsed: "Yesterday" },
  { id: "ag6", name: "Ticket splitter", purpose: "PRD to ClickUp tickets", workspace: "Products", provider: "OpenAI", model: "GPT", enabled: false, lastUsed: "Never" },
];
