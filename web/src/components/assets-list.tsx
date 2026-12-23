"use client";

import { useState } from "react";
import { FileAudio, FileImage, FileVideo, FolderOpen, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/copy-button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LoadError, Loading } from "@/components/load-state";
import { fileName, sourceName, useAssets } from "@/lib/assets";
import { bytes } from "@/lib/format";

const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";
const kindOf = (mime: string | null) => (mime?.startsWith("video") ? "Video" : mime?.startsWith("audio") ? "Audio" : mime?.startsWith("image") ? "Image" : "Other");
const icon: Record<string, LucideIcon> = { Video: FileVideo, Audio: FileAudio, Image: FileImage, Other: FolderOpen };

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
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search assets" placeholder="Search by name" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Kind" className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Kind: all</option>
          {["Video", "Audio", "Image", "Other"].map((k) => <option key={k}>{k}</option>)}
        </select>
        <select aria-label="Source" className={selectCls} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Source: all</option>
          {Object.entries(sourceName).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {data && <span className="ml-auto self-center text-sm text-muted-foreground">{shown.length} {shown.length === 1 ? "file" : "files"} · {bytes(total)}</span>}
      </div>

      {loading ? <Loading what="assets" /> : error ? <LoadError what="assets" error={error} reload={reload} /> : !items.length && !source ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
          <FolderOpen className="size-8" /><p>Footage and renders appear here once a pipeline has used them.</p>
        </CardContent></Card>
      ) : !shown.length ? (
        <p className="text-muted-foreground">No assets match these filters.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((a) => {
            const k = kindOf(a.mimeType); const Icon = icon[k];
            return (
              <li key={a.id}>
                <Card><CardContent className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Icon className="size-5 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 break-all font-medium">{fileName(a.storageUri)}</span>
                    <Badge className="bg-secondary text-secondary-foreground">{sourceName[a.source]}</Badge>
                    {a.retentionState !== "active" && <Badge className="bg-muted text-muted-foreground capitalize">{a.retentionState}</Badge>}
                    <span className="ml-auto text-sm text-muted-foreground">{a.sizeBytes === null ? "Size unknown" : bytes(a.sizeBytes)}</span>
                  </div>
                  <div className="break-all font-mono text-xs text-muted-foreground">{a.storageUri}</div>
                  <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                    <span>{k} · {new Date(a.createdAt).toLocaleDateString()}</span>
                    <span>{a.rightsNote ? `Rights: ${a.rightsNote}` : "No rights note"}</span>
                    <span className="ml-auto"><CopyButton text={a.storageUri} label="Copy path" /></span>
                  </div>
                </CardContent></Card>
              </li>
            );
          })}
          {data?.nextCursor && <li className="text-sm text-muted-foreground">Showing the newest {items.length} files.</li>}
        </ul>
      )}
    </div>
  );
}
