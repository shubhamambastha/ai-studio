"use client";

import { useState } from "react";
import { FileAudio, FileImage, FileVideo, FolderOpen, type LucideIcon } from "lucide-react";
import { Empty, Tile } from "@/components/accents";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/copy-button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LoadError, Loading } from "@/components/load-state";
import { fileName, sourceName, useAssets } from "@/lib/assets";
import { bytes } from "@/lib/format";
import type { Hue } from "@/lib/hues";

const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";
const kindOf = (mime: string | null) => (mime?.startsWith("video") ? "Video" : mime?.startsWith("audio") ? "Audio" : mime?.startsWith("image") ? "Image" : "Other");
const icon: Record<string, LucideIcon> = { Video: FileVideo, Audio: FileAudio, Image: FileImage, Other: FolderOpen };
const hue: Record<string, Hue> = { Video: "red", Audio: "yellow", Image: "blue", Other: "aqua" };

// GET /assets, newest first. The source filter goes to the API; name and kind narrow what has loaded.
export function AssetsList() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [source, setSource] = useState("");

  const { data, error, loading, reload } = useAssets(source);

  const items = data?.items ?? [];
  const shown = items.filter((a) => (!q || fileName(a.storageUri).toLowerCase().includes(q.toLowerCase())) && (!kind || kindOf(a.mimeType) === kind));
  const total = shown.reduce((n, a) => n + (a.sizeBytes ?? 0), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="search-bar">
        <Input aria-label="Search assets" placeholder="Search by name" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Kind" className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Kind: all</option>
          {["Video", "Audio", "Image", "Other"].map((k) => <option key={k}>{k}</option>)}
        </select>
        <select aria-label="Source" className={selectCls} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Source: all</option>
          {Object.entries(sourceName).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {data && <span className="ml-auto self-center text-body text-muted-foreground">{shown.length} {shown.length === 1 ? "file" : "files"} · {bytes(total)}</span>}
      </div>

      {loading ? <Loading what="assets" /> : error ? <LoadError what="assets" error={error} reload={reload} /> : !items.length && !source ? (
        <Empty icon={FolderOpen} hue="blue"><p>Footage and renders appear here once a pipeline has used them.</p>
        </Empty>
      ) : !shown.length ? (
        <p className="text-muted-foreground">No assets match these filters.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {shown.map((a) => {
            const k = kindOf(a.mimeType); const Icon = icon[k];
            return (
              <li key={a.id}>
                <Card><CardContent className="flex items-start gap-4">
                  <Tile hue={hue[k]}><Icon className="size-5" aria-hidden /></Tile>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-all font-semibold">{fileName(a.storageUri)}</span>
                    <Badge className="bg-secondary text-secondary-foreground">{sourceName[a.source]}</Badge>
                    {a.retentionState !== "active" && <Badge className="bg-muted text-muted-foreground capitalize">{a.retentionState}</Badge>}
                    <span className="ml-auto text-body text-muted-foreground">{a.sizeBytes === null ? "Size unknown" : bytes(a.sizeBytes)}</span>
                  </div>
                  <div className="break-all text-caption text-muted-foreground">{a.storageUri}</div>
                  <div className="flex flex-wrap items-center gap-x-4 text-body text-muted-foreground">
                    <span>{k} · {new Date(a.createdAt).toLocaleDateString()}</span>
                    <span>{a.rightsNote ? `Rights: ${a.rightsNote}` : "No rights note"}</span>
                    <span className="ml-auto"><CopyButton text={a.storageUri} label="Copy path" /></span>
                  </div>
                  </div>
                </CardContent></Card>
              </li>
            );
          })}
          {data?.nextCursor && <li className="text-body text-muted-foreground">Showing the newest {items.length} files.</li>}
        </ul>
      )}
    </div>
  );
}
