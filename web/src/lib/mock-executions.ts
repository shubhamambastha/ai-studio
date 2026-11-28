// Static data for the Step 1 shell. Replaced by the API client in Step 2.
// Prompts are never stored as text here: only a hash and a size, as the docs require.
export type ModelCall = { provider: string; model: string; tokensIn: number; tokensOut: number; costUsd: number; latencyMs: number; ok: boolean; error?: string };
export type ToolCall = { name: string; input: string; output: string; durationMs: number };
export type Execution = {
  id: string; step: string; agent: string; status: "Done" | "Failed"; retries: number; durationMs: number;
  promptHash: string; promptBytes: number; modelCalls: ModelCall[]; toolCalls: ToolCall[];
  error?: { summary: string; details: string }; artifactId?: string;
};

export const executions: Record<string, Execution[]> = {
  "run-1": [
    {
      id: "x1", step: "Transcribe footage", agent: "Transcriber", status: "Done", retries: 0, durationMs: 118_000,
      promptHash: "sha256:9f2c…a41e", promptBytes: 1840,
      modelCalls: [{ provider: "OpenAI", model: "GPT", tokensIn: 22_400, tokensOut: 18_900, costUsd: 0.12, latencyMs: 96_000, ok: true }],
      toolCalls: [],
    },
    {
      id: "x2", step: "Draft cut plan", agent: "Cut planner", status: "Done", retries: 0, durationMs: 64_000,
      promptHash: "sha256:3b7d…c90a", promptBytes: 6120,
      modelCalls: [
        { provider: "Anthropic", model: "Claude", tokensIn: 31_000, tokensOut: 2_800, costUsd: 0.21, latencyMs: 38_000, ok: true },
        { provider: "Anthropic", model: "Claude", tokensIn: 9_500, tokensOut: 1_200, costUsd: 0.1, latencyMs: 12_000, ok: true },
      ],
      toolCalls: [
        { name: "Read artifacts", input: "kind=transcript, run=run-1", output: "1 transcript, 8,420 words", durationMs: 220 },
        { name: "Read artifacts", input: "kind=brand, workspace=YouTube", output: "1 note", durationMs: 140 },
        { name: "Save memory", input: "kind=Feedback, text=[redacted]", output: "Skipped: approval policy", durationMs: 90 },
      ],
      artifactId: "ar1",
    },
  ],
  "run-3": [
    {
      id: "y1", step: "Research", agent: "Researcher", status: "Done", retries: 0, durationMs: 82_000,
      promptHash: "sha256:51ae…77f2", promptBytes: 2410,
      modelCalls: [{ provider: "Google", model: "Gemini", tokensIn: 14_200, tokensOut: 6_100, costUsd: 0.08, latencyMs: 61_000, ok: true }],
      toolCalls: [{ name: "Web search", input: "query=[redacted]", output: "6 results", durationMs: 1_900 }],
    },
    {
      id: "y2", step: "Stack pick", agent: "Stack advisor", status: "Failed", retries: 2, durationMs: 47_000,
      promptHash: "sha256:c0d4…1b3e", promptBytes: 3380,
      modelCalls: [
        { provider: "OpenAI", model: "GPT", tokensIn: 8_900, tokensOut: 0, costUsd: 0, latencyMs: 1_300, ok: false, error: "Rate limited (429)" },
        { provider: "OpenAI", model: "GPT", tokensIn: 8_900, tokensOut: 0, costUsd: 0, latencyMs: 1_100, ok: false, error: "Rate limited (429)" },
        { provider: "OpenAI", model: "GPT", tokensIn: 8_900, tokensOut: 0, costUsd: 0, latencyMs: 1_200, ok: false, error: "Rate limited (429)" },
      ],
      toolCalls: [],
      error: {
        summary: "The model provider kept rate limiting this step. It was retried 2 times, then stopped. Retry the step in a few minutes.",
        details: "OpenAI responded 429 Too Many Requests on all 3 attempts. Retry-after: 30 s. No output was produced.",
      },
    },
  ],
  "run-6": [],
};

export const historyRunIds = Object.keys(executions);
