// Static data for the Step 1 shell. The real shapes come from the API (Part 5, Step 4).
import { agents, type Agent } from "@/lib/mock";

export const providerList = ["OpenRouter", "Anthropic", "OpenAI", "Google"];
export const workspaceList = ["YouTube", "Instagram", "Products"];
export const memoryScopes = ["This workspace only", "No memory"];

// Each tool shows its side effect. `external` tools need the "external writes" permission.
export const tools = [
  { id: "read_artifacts", label: "Read artifacts", effect: "Reads past outputs. Changes nothing.", external: false },
  { id: "web_search", label: "Web search", effect: "Sends search queries to the internet.", external: false },
  { id: "save_memory", label: "Save memory", effect: "Adds notes to this workspace's memory.", external: false },
  { id: "clickup", label: "Create ClickUp tickets", effect: "Creates items in ClickUp after you approve.", external: true },
  { id: "drive_upload", label: "Upload to Drive", effect: "Writes files to Google Drive after you approve.", external: true },
];

export type AgentForm = {
  name: string; purpose: string; workspace: string;
  provider: string; model: string; temperature: string; maxOutput: string;
  instructions: string; tools: string[]; memoryScope: string;
  externalWrites: boolean; network: boolean; outputSchema: string; providerOptions: string;
};

export const blankAgent: AgentForm = {
  name: "", purpose: "", workspace: "YouTube", provider: "Anthropic", model: "Claude", temperature: "0.7", maxOutput: "4000",
  instructions: "", tools: ["read_artifacts"], memoryScope: "This workspace only",
  externalWrites: false, network: false, outputSchema: "Markdown text.", providerOptions: "{}",
};

export const findAgent = (id: string): Agent | undefined => agents.find((a) => a.id === id);

export function formFor(a: Agent): AgentForm {
  return {
    ...blankAgent,
    name: a.name, purpose: a.purpose, workspace: a.workspace, provider: a.provider, model: a.model,
    instructions: `You are ${a.name}. ${a.purpose}. Keep to the workspace brand voice and cite sources.`,
    tools: ["read_artifacts", "web_search"], network: true,
  };
}
