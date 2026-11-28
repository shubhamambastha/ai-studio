"use client";

import { useState } from "react";
import { Check, Copy, FileAudio, FileImage, FileVideo, FolderOpen, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { bytes, when } from "@/lib/format";
import type { Asset } from "@/lib/mock-assets";

const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";
const kindOf = (mime: string) => (mime.startsWith("video") ? "Video" : mime.startsWith("audio") ? "Audio" : mime.startsWith("image") ? "Image" : "Other");
const icon: Record<string, LucideIcon> = { Video: FileVideo, Audio: FileAudio, Image: FileImage, Other: FolderOpen };

function CopyPath({ uri }: { uri: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(uri); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ }
  }
  return <Button variant="ghost" size="sm" onClick={copy}>{done ? <Check /> : <Copy />}{done ? "Copied" : "Copy path"}</Button>;
}

export function AssetsList({ items }: { items: Asset[] }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [source, setSource] = useState("");

  const shown = items.filter((a) =>
    (!q || a.name.toLowerCase().includes(q.toLowerCase())) && (!kind || kindOf(a.mime) === kind) && (!source || a.source === source));
  const total = shown.reduce((n, a) => n + a.sizeBytes, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search assets" placeholder="Search by name" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Kind" className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Kind: all</option>
          {["Video", "Audio", "Image"].map((k) => <option key={k}>{k}</option>)}
        </select>
        <select aria-label="Source" className={selectCls} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Source: all</option>
          {["NAS", "Drive", "Render"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="ml-auto self-center text-sm text-muted-foreground">{shown.length} files · {bytes(total)}</span>
      </div>

      {!items.length ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
          <FolderOpen className="size-8" /><p>Footage and renders appear here once a pipeline has used them.</p>
        </CardContent></Card>
      ) : !shown.length ? (
        <p className="text-muted-foreground">No assets match these filters.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((a) => {
            const k = kindOf(a.mime); const Icon = icon[k];
            return (
              <li key={a.id}>
                <Card><CardContent className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Icon className="size-5 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 break-all font-medium">{a.name}</span>
                    <Badge className="bg-secondary text-secondary-foreground">{a.source}</Badge>
                    {a.retention === "Archived" && <Badge className="bg-muted text-muted-foreground">Archived</Badge>}
                    <span className="ml-auto text-sm text-muted-foreground">{bytes(a.sizeBytes)}</span>
                  </div>
                  <div className="break-all font-mono text-xs text-muted-foreground">{a.storageUri}</div>
                  <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                    <span>{k} · {when(a.daysAgo)}</span>
                    <span>{a.rightsNote ? `Rights: ${a.rightsNote}` : "No rights note"}</span>
                    <span className="ml-auto"><CopyPath uri={a.storageUri} /></span>
                  </div>
                </CardContent></Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
