"use client";

import { useApi } from "@/lib/use-api";

// GET /artifacts list items and GET /artifacts/:id (docs/api.md). `content` is the structured output in docs/output-schemas.md.
export type ArtifactSummary = {
  id: string; workspaceId: string | null; workspaceTitle: string | null; runId: string | null; pipelineName: string | null;
  stepId: string | null; kind: string; title: string; approved: boolean; approvedAt: string | null; createdAt: string;
};
export type Source = { url?: string; title?: string; retrievedAt?: string; [k: string]: unknown };
export type Artifact = ArtifactSummary & { content: Record<string, unknown> | string; metadata: Record<string, unknown> | null; uri: string | null; sources: Source[] };

export const kindLabel = (kind: string) => { if (kind === "prd") return "PRD"; const s = kind.replaceAll("_", " "); return s[0].toUpperCase() + s.slice(1); };

// ponytail: the newest 200 (the API's page limit). Add "Load more" with nextCursor when there are more.
export const useArtifacts = (query = "") => useApi<{ items: ArtifactSummary[]; nextCursor: string | null }>(`/artifacts?limit=200${query}`);
