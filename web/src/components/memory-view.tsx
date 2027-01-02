"use client";

import Link from "next/link";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadError, Loading } from "@/components/load-state";
import { api, describe } from "@/lib/api";
import { kindHelp, kindName, memoryKinds, useMemories, type Memory, type MemoryKind } from "@/lib/memories";
import type { Hue } from "@/lib/hues";
import { useWorkspaces } from "@/lib/workspaces";

const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";
const hue: Record<MemoryKind, Hue> = { brand: "yellow", fact: "blue", feedback: "red", decision: "aqua" };
const MAX = 5000; // api/src/memories/memories.schema.ts

// One workspace's memories: GET /memories?workspaceId=, with add (POST), edit (PATCH) and delete (DELETE). Every request
// names the workspace, and the API finds a memory only inside it.
export function MemoryView() {
  const workspaces = useWorkspaces();
  const [picked, setPicked] = useState("");
  const ws = workspaces.data?.find((w) => w.id === picked) ?? workspaces.data?.[0];
  const memories = useMemories(ws?.id);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ content: "", kind: "fact" as MemoryKind });
  const [deleting, setDeleting] = useState<Memory | null>(null);
  const [add, setAdd] = useState({ content: "", kind: "fact" as MemoryKind });
  const [error, setError] = useState<{ where: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (workspaces.loading) return <Loading what="workspaces" />;
  if (workspaces.error) return <LoadError what="workspaces" error={workspaces.error} reload={workspaces.reload} />;
  if (!ws) return <p className="text-muted-foreground">No workspaces yet. Run the seed on the API to create them.</p>;
  const scope = `workspaceId=${ws.id}`;

  async function send(where: string, fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); memories.reload(); return true; } catch (e) { setError({ where, text: describe(e) }); return false; } finally { setBusy(false); }
  }
  async function save() {
    if (!draft.content.trim()) return setError({ where: "edit", text: "Text can't be empty." });
    if (await send("edit", () => api(`/memories/${editing}?${scope}`, { method: "PATCH", body: { content: draft.content.trim(), kind: draft.kind } }))) setEditing(null);
  }
  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!add.content.trim()) return;
    if (await send("add", () => api("/memories", { method: "POST", body: { workspaceId: ws!.id, kind: add.kind, content: add.content.trim() } }))) setAdd({ ...add, content: "" });
  }
  const failure = (where: string) => error?.where === where && <p role="alert" className="text-body text-destructive">{error.text}</p>;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-4">
        <select aria-label="Workspace" className={selectCls} value={ws.id} onChange={(e) => { setPicked(e.target.value); setEditing(null); setError(null); }}>
          {workspaces.data?.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
        <p className="text-body text-muted-foreground">Memories from other workspaces are never used in {ws.title}.</p>
      </div>

      <form onSubmit={addNote} className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-60 flex-1 flex-col gap-2">
          <label htmlFor="new-note" className="text-body font-semibold">Add a note</label>
          <Textarea id="new-note" rows={2} maxLength={MAX} value={add.content} onChange={(e) => setAdd({ ...add, content: e.target.value })} placeholder="Something the agents should remember" />
        </div>
        <select aria-label="Kind of new note" className={selectCls} value={add.kind} onChange={(e) => setAdd({ ...add, kind: e.target.value as MemoryKind })}>
          {memoryKinds.map((k) => <option key={k} value={k}>{kindName[k]}</option>)}
        </select>
        <Button type="submit" disabled={busy || !add.content.trim()}>Add</Button>
        <div className="basis-full">{failure("add")}</div>
      </form>

      {memories.loading ? <Loading what="memories" /> : memories.error ? <LoadError what="memories" error={memories.error} reload={memories.reload} /> : <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">{memoryKinds.map((kind) => {
        const group = (memories.data ?? []).filter((m) => m.kind === kind);
        return (
          <section key={kind} aria-labelledby={`k-${kind}`}>
            <Card glow={hue[kind]}>
              <CardHeader><CardTitle id={`k-${kind}`}>{kindName[kind]}</CardTitle></CardHeader>
              <CardContent>
                {!group.length ? (
                  <p className="text-body text-muted-foreground">Nothing here yet. {kindHelp[kind]}</p>
                ) : (
                  <ul>
                    {group.map((m) => (
                      <li key={m.id} className="flex flex-col gap-2 border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
                        {editing === m.id ? (
                          <>
                            <Textarea aria-label="Memory text" maxLength={MAX} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} aria-invalid={error?.where === "edit"} />
                            {failure("edit")}
                            <div className="flex flex-wrap gap-2">
                              <select aria-label="Kind" className={selectCls} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as MemoryKind })}>
                                {memoryKinds.map((k) => <option key={k} value={k}>{kindName[k]}</option>)}
                              </select>
                              <Button disabled={busy} onClick={() => void save()}>Save</Button>
                              <Button variant="outline" onClick={() => { setEditing(null); setError(null); }}>Cancel</Button>
                            </div>
                          </>
                        ) : (
                          <>
                            <p className="whitespace-pre-wrap">{m.content}</p>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-body text-muted-foreground">
                              <span>{m.sourceArtifactId ? <Link href={`/artifacts/${m.sourceArtifactId}`} className="tap inline-block underline">From an artifact</Link> : "You wrote this"}</span>
                              <span>{new Date(m.updatedAt ?? m.createdAt).toLocaleDateString()}</span>
                              <span className="ml-auto flex gap-2">
                                <Button variant="ghost" size="sm" onClick={() => { setEditing(m.id); setDraft({ content: m.content, kind: m.kind }); setError(null); }}><Pencil /> Edit</Button>
                                <Button variant="ghost" size="sm" onClick={() => setDeleting(m)}><Trash2 /> Delete</Button>
                              </span>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </section>
        );
      })}</div>}
      {failure("delete")}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this memory?</AlertDialogTitle>
            <AlertDialogDescription>“{deleting?.content}” will be removed. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const m = deleting; setDeleting(null); if (m) void send("delete", () => api(`/memories/${m.id}?${scope}`, { method: "DELETE" })); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
