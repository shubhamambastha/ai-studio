// Demo data: the API has no route for this yet. The screen says so (components/demo-notice.tsx). Mirrors the `assets` table (db/migrations/003_assets.sql).
// Binary files stay on the NAS or Drive; the app only holds records.
export type Asset = {
  id: string; name: string; storageUri: string; mime: string; sizeBytes: number;
  source: "Drive" | "NAS" | "Render"; retention: "Active" | "Archived"; rightsNote?: string; daysAgo: number;
};

export const assets: Asset[] = [
  { id: "as1", name: "home-server-take-01.mp4", storageUri: "nas://footage/home-server/take-01.mp4", mime: "video/mp4", sizeBytes: 4_800_000_000, source: "NAS", retention: "Active", rightsNote: "Own footage", daysAgo: 1 },
  { id: "as2", name: "home-server-take-02.mp4", storageUri: "nas://footage/home-server/take-02.mp4", mime: "video/mp4", sizeBytes: 3_200_000_000, source: "NAS", retention: "Active", rightsNote: "Own footage", daysAgo: 1 },
  { id: "as3", name: "home-server-tour-rough-cut-v1.mp4", storageUri: "nas://renders/home-server-tour/rough-cut-v1.mp4", mime: "video/mp4", sizeBytes: 612_000_000, source: "Render", retention: "Active", daysAgo: 0 },
  { id: "as4", name: "broll-rack-closeup.mov", storageUri: "drive://1AbC/broll-rack-closeup.mov", mime: "video/quicktime", sizeBytes: 920_000_000, source: "Drive", retention: "Active", rightsNote: "Licensed stock, YouTube use only", daysAgo: 12 },
  { id: "as5", name: "narration-vo-final.wav", storageUri: "nas://audio/narration-vo-final.wav", mime: "audio/wav", sizeBytes: 86_000_000, source: "NAS", retention: "Active", daysAgo: 3 },
  { id: "as6", name: "thumbnail-spreadsheets.png", storageUri: "nas://thumbnails/spreadsheets.png", mime: "image/png", sizeBytes: 1_400_000, source: "Render", retention: "Active", daysAgo: 0 },
  { id: "as7", name: "old-intro-draft.mp4", storageUri: "nas://archive/old-intro-draft.mp4", mime: "video/mp4", sizeBytes: 240_000_000, source: "Render", retention: "Archived", daysAgo: 45 },
];
