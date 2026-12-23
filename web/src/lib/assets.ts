"use client";

import { useApi } from "@/lib/use-api";

// GET /assets (docs/api.md). Binary files stay on the NAS or Drive; the app only holds records.
export type AssetSource = "drive" | "nas" | "render";
export type Asset = {
  id: string; storageUri: string; mimeType: string | null; sizeBytes: number | null; source: AssetSource;
  rightsNote: string | null; retentionState: string; createdAt: string;
};

export const sourceName: Record<AssetSource, string> = { nas: "NAS", drive: "Drive", render: "Render" };
export const fileName = (uri: string) => uri.split("/").pop() || uri;

// ponytail: the newest 200 (the API's page limit). Add "Load more" with nextCursor when there are more.
export const useAssets = (source = "") => useApi<{ items: Asset[]; nextCursor: string | null }>(`/assets?limit=200${source && `&source=${source}`}`);
