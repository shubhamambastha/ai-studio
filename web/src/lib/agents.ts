import { api, ApiError } from "@/lib/api";

// GET /agents (summaries) and GET /agents/:id (the full configuration), as docs/api.md describes them.
export type Provider = "anthropic" | "openai" | "gemini" | "openrouter";
export type AgentSummary = { id: string; workspaceId: string; name: string; purpose: string; provider: Provider; model: string; enabled: boolean };
export type Agent = AgentSummary & {
  systemPrompt: string; temperature: number; maxOutputTokens: number; allowedTools: string[]; memoryScope: "workspace";
  outputSchema: string | null; providerOptions: Record<string, unknown>; executionPermissions: { externalWrites: boolean; network: boolean };
};

export const providers: Record<Provider, string> = { openrouter: "OpenRouter", anthropic: "Anthropic", openai: "OpenAI", gemini: "Google Gemini" };

// The server's tool allowlist (api/src/agents/catalog.ts), described as in docs/agents.md. The API has no route for it.
export const tools = [
  { id: "memory_read", label: "Read memory", effect: "Searches this workspace's memories. Changes nothing." },
  { id: "artifact_read", label: "Read artifacts", effect: "Reads approved outputs in this workspace. Changes nothing." },
  { id: "web_search", label: "Web search", effect: "Sends search queries to the internet." },
  { id: "web_fetch", label: "Fetch a web page", effect: "Reads one page from an allowed site." },
  { id: "youtube_read", label: "Read YouTube", effect: "Reads channel and video details from YouTube." },
  { id: "video_watch", label: "Watch YouTube videos", effect: "Has Gemini watch a public video. Costs money for every minute of video." },
  { id: "vidiq_keywords", label: "Research keywords (vidIQ)", effect: "Looks up YouTube search demand. Costs 5 vidIQ credits each time." },
  { id: "vidiq_outliers", label: "Find breakout videos (vidIQ)", effect: "Finds videos that beat their channel's usual views. Costs 5 vidIQ credits each time." },
  { id: "vidiq_title_score", label: "Score a title (vidIQ)", effect: "Rates how clickable a video title is. Costs 5 vidIQ credits each time." },
  { id: "transcript_read", label: "Read transcripts", effect: "Reads a transcript saved in this run." },
  { id: "drive_list", label: "List Drive footage", effect: "Lists files in the footage folder. Read-only." },
  { id: "clickup_propose", label: "Propose ClickUp tasks", effect: "Prepares tasks. They are created only after you approve.", external: true },
  { id: "drive_propose_upload", label: "Propose a Drive upload", effect: "Prepares an upload. It happens only after you approve.", external: true },
  { id: "notify_propose", label: "Propose a notification", effect: "Prepares a message to you." },
];
export const toolLabel = (id: string) => tools.find((t) => t.id === id)?.label ?? id;

// The output schema names in docs/output-schemas.md (api/src/agents/catalog.ts OUTPUT_SCHEMAS).
export const outputSchemas = [
  "ideas", "research", "script", "brief", "market_research", "stack_options", "prd", "user_stories",
  "ticket_batch", "shot_list", "instagram_drafts", "fact_check", "cut_plan",
];

/** What "Create with AI" returns: the settings for the form. Nothing is saved yet. */
export type AgentDraft = Pick<Agent, "name" | "purpose" | "systemPrompt" | "provider" | "model" | "temperature" | "maxOutputTokens" | "allowedTools" | "outputSchema">;
type DraftState = { status: "pending" } | { status: "done"; draft: AgentDraft } | { status: "failed"; error: string };

const POLL_MS = 1500;
const GIVE_UP_MS = 5 * 60_000; // the worker allows two minutes a try, and one retry

/** Starts a draft and waits for it. Throws an ApiError with the reason if it fails. */
export async function draftAgent(body: { workspaceId: string; description: string }, signal: AbortSignal): Promise<AgentDraft> {
  const { id } = await api<{ id: string }>("/agents/drafts", { method: "POST", body, signal });
  for (const end = Date.now() + GIVE_UP_MS; Date.now() < end; ) {
    const s = await api<DraftState>(`/agents/drafts/${id}`, { signal }).catch((e): DraftState => {
      if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) return { status: "pending" }; // a blip: the draft is still being written
      throw e;
    });
    if (s.status === "done") return s.draft;
    if (s.status === "failed") throw new ApiError(422, { message: `AI could not draft the agent. ${s.error}` });
    await new Promise((r) => setTimeout(r, POLL_MS));
    signal.throwIfAborted();
  }
  throw new ApiError(408, { message: "The draft is taking too long. Check that the worker is running, then try again." });
}
