"use client";

import { useApi } from "@/lib/use-api";

// GET /memories?workspaceId= (docs/api.md). Every memory route names its workspace, and an item is found only inside it.
export type MemoryKind = "brand" | "fact" | "feedback" | "decision";
export type Memory = {
  id: string; workspaceId: string; kind: MemoryKind; content: string; source: "owner" | "artifact"; sourceArtifactId: string | null;
  confidence: number | null; createdAt: string; updatedAt: string | null; editedBy: string | null; expiresAt: string | null;
};

export const memoryKinds: MemoryKind[] = ["brand", "fact", "feedback", "decision"];
export const kindHelp: Record<MemoryKind, string> = {
  brand: "Voice, tone and style rules every agent follows.",
  fact: "Things that are true about you, your audience or your products.",
  feedback: "What you liked or didn't like in past outputs.",
  decision: "Choices you made, so agents don't reopen them.",
};
export const kindName: Record<MemoryKind, string> = { brand: "Brand", fact: "Fact", feedback: "Feedback", decision: "Decision" };

export const useMemories = (workspaceId: string | undefined, kind?: MemoryKind) =>
  useApi<Memory[]>(workspaceId ? `/memories?workspaceId=${workspaceId}${kind ? `&kind=${kind}` : ""}` : null);
