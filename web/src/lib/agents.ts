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
