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
import { when } from "@/components/artifacts-list";
import { kindHelp, kinds, workspaces, type Kind, type Memory } from "@/lib/mock-memory";

const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";

export function MemoryView({ initial }: { initial: Memory[] }) {
  const [items, setItems] = useState(initial);
  const [ws, setWs] = useState(workspaces[0]);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ text: "", kind: "Facts" as Kind });
  const [deleting, setDeleting] = useState<Memory | null>(null);
  const [add, setAdd] = useState({ text: "", kind: "Facts" as Kind });
  const [error, setError] = useState("");

  const mine = items.filter((m) => m.workspace === ws);

  function startEdit(m: Memory) { setEditing(m.id); setDraft({ text: m.text, kind: m.kind }); setError(""); }
  function save() {
    if (!draft.text.trim()) return setError("Text can't be empty.");
    setItems((xs) => xs.map((m) => (m.id === editing ? { ...m, ...draft, text: draft.text.trim() } : m))); // real app: PATCH /memories/:id
    setEditing(null); setError("");
  }
  function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!add.text.trim()) return;
    setItems((xs) => [{ id: `m${Date.now()}`, workspace: ws, kind: add.kind, text: add.text.trim(), daysAgo: 0 }, ...xs]);
    setAdd({ ...add, text: "" });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Workspace" className={selectCls} value={ws} onChange={(e) => { setWs(e.target.value); setEditing(null); }}>
          {workspaces.map((w) => <option key={w}>{w}</option>)}
        </select>
        <p className="text-sm text-muted-foreground">Memories from other workspaces are never used in {ws}.</p>
      </div>

      <form onSubmit={addNote} className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-60 flex-1 flex-col gap-1.5">
          <label htmlFor="new-note" className="text-sm font-medium">Add a note</label>
          <Textarea id="new-note" rows={2} value={add.text} onChange={(e) => setAdd({ ...add, text: e.target.value })} placeholder="Something the agents should remember" />
        </div>
        <select aria-label="Kind of new note" className={selectCls} value={add.kind} onChange={(e) => setAdd({ ...add, kind: e.target.value as Kind })}>
          {kinds.map((k) => <option key={k}>{k}</option>)}
        </select>
        <Button type="submit" disabled={!add.text.trim()}>Add</Button>
      </form>

      {kinds.map((kind) => {
        const group = mine.filter((m) => m.kind === kind);
        return (
          <section key={kind} aria-labelledby={`k-${kind}`}>
            <Card>
              <CardHeader><CardTitle id={`k-${kind}`} className="text-xl">{kind}</CardTitle></CardHeader>
              <CardContent>
                {!group.length ? (
                  <p className="text-sm text-muted-foreground">Nothing here yet. {kindHelp[kind]}</p>
                ) : (
                  <ul>
                    {group.map((m) => (
                      <li key={m.id} className="flex flex-col gap-2 border-t py-3 first:border-t-0 first:pt-0">
                        {editing === m.id ? (
                          <>
                            <Textarea aria-label="Memory text" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} aria-invalid={!!error} />
                            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                            <div className="flex flex-wrap gap-2">
                              <select aria-label="Kind" className={selectCls} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Kind })}>
                                {kinds.map((k) => <option key={k}>{k}</option>)}
                              </select>
                              <Button onClick={save}>Save</Button>
                              <Button variant="outline" onClick={() => { setEditing(null); setError(""); }}>Cancel</Button>
                            </div>
                          </>
                        ) : (
                          <>
                            <p>{m.text}</p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                              <span>{m.artifactId ? <Link href={`/artifacts/${m.artifactId}`} className="underline">From an artifact</Link> : "You wrote this"}</span>
                              <span>{when(m.daysAgo)}</span>
                              <span className="ml-auto flex gap-1">
                                <Button variant="ghost" size="sm" onClick={() => startEdit(m)}><Pencil /> Edit</Button>
                                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(m)}><Trash2 /> Delete</Button>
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
      })}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this memory?</AlertDialogTitle>
            <AlertDialogDescription>“{deleting?.text}” will be removed. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setItems((xs) => xs.filter((m) => m.id !== deleting?.id)); setDeleting(null); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
