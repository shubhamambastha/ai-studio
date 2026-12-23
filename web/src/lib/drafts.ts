"use client";

import { useApi } from "@/lib/use-api";

// GET /drafts (docs/api.md): the hooks, captions and calls to action inside `instagram_drafts` artifacts.
export type DraftKind = "hook" | "caption" | "cta";
export type Draft = {
  id: string; artifactId: string; kind: DraftKind; index: number; text: string; title: string;
  approved: boolean; publishedAt: string | null; createdAt: string;
};
export const draftKindName: Record<DraftKind, string> = { hook: "Hook", caption: "Caption", cta: "Call to action" };

// Nothing is published by the app. "Published" means you posted it yourself and marked it.
export const draftStatuses = ["Not approved", "Approved", "Published"] as const;
export type DraftStatus = (typeof draftStatuses)[number];
export const draftStatus = (d: Draft): DraftStatus => (d.publishedAt ? "Published" : d.approved ? "Approved" : "Not approved");

export const useDrafts = () => useApi<Draft[]>("/drafts");
