"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { draftAgent, type AgentDraft as Draft } from "@/lib/agents";
import { describe } from "@/lib/api";
import type { useWorkspaces } from "@/lib/workspaces";

type Props = {
  workspaces: NonNullable<ReturnType<typeof useWorkspaces>["data"]>;
  workspaceId: string;
  onWorkspace: (id: string) => void;
  /** The form below has something the owner typed, which a draft would replace. */
  hasWork: boolean;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onDraft: (d: Draft) => void;
};

// "Create with AI" on the Create agent page: describe the agent, and the form below is filled in to review and save.
export function AgentDraft({ workspaces, workspaceId, onWorkspace, hasWork, busy, onBusy, onDraft }: Props) {
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [ask, setAsk] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []); // stop asking once the page is left

  async function run() {
    const c = (ctrl.current = new AbortController());
    setError(""); setReady(false); onBusy(true);
    try {
      onDraft(await draftAgent({ workspaceId, description: description.trim() }, c.signal));
      setReady(true);
    } catch (e) {
      if (!c.signal.aborted) setError(describe(e));
    } finally {
      if (!c.signal.aborted) onBusy(false);
    }
  }

  function start() {
    if (!workspaceId) return setError("Pick a workspace.");
    if (description.trim().length < 10) return setError("Describe the agent in a sentence or two.");
    if (hasWork) setAsk(true);
    else void run();
  }

  return (
    <Card glow="blue">
      <CardHeader><CardTitle>Create with AI</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="draft-workspace" className="text-body font-semibold">Workspace for this agent</label>
          <select id="draft-workspace" className="h-11 rounded-lg border border-input bg-card px-2 text-body" value={workspaceId} disabled={busy} onChange={(e) => onWorkspace(e.target.value)}>
            <option value="">Pick a workspace</option>
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="draft-description" className="text-body font-semibold">What should this agent do?</label>
          <Textarea id="draft-description" rows={3} maxLength={4000} value={description} readOnly={busy} aria-describedby={error ? "draft-e" : undefined}
            placeholder="Writes five opening hooks for an approved video idea, in my brand voice." onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error && <p id="draft-e" role="alert" className="text-body text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={busy} onClick={start}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}{busy ? "Drafting" : "Draft agent"}</Button>
          <span role="status" className="text-body text-muted-foreground">
            {busy ? "This can take a minute." : ready ? "The form below is filled in. Check it, then press Create agent." : "Fills in the form below. You review it before anything is saved."}
          </span>
        </div>
      </CardContent>

      <AlertDialog open={ask} onOpenChange={setAsk}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Replace what&apos;s in the form?</AlertDialogTitle><AlertDialogDescription>The draft will replace what you typed below.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction onClick={() => { setAsk(false); void run(); }}>Replace</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
