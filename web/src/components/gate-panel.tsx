"use client";

import { useId, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ApiError, describe } from "@/lib/api";

export type GateProps = {
  /** Shown as the card heading. Omit with `bare` when the parent already has a heading. */
  title?: string;
  /** The preview of what is being decided. Always shown before the buttons. */
  children?: React.ReactNode;
  /** Reworks used so far. Leave out for decisions that can't be reworked. */
  rework?: number;
  maxReworks?: number;
  approveLabel?: string;
  rejectLabel?: string;
  /** May return a promise. If it throws, the typed note is kept and an error shows. */
  onApprove: () => void | Promise<void>;
  /** Called with the trimmed note. Rejecting always needs one. */
  onReject: (note: string) => void | Promise<void>;
  /** After the last rework, the only choices are approve or cancel. Asks to confirm. */
  onCancel?: () => void | Promise<void>;
  /** Render only the preview, note and buttons, without a card around them. */
  bare?: boolean;
};

// The shared gate panel (Run detail and Approvals). Reject needs a note. A failed request keeps what was typed.
export function GatePanel({
  title, children, rework, maxReworks = 2, approveLabel = "Approve", rejectLabel = "Reject with note",
  onApprove, onReject, onCancel, bare,
}: GateProps) {
  const id = useId();
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const forced = rework !== undefined && rework >= maxReworks;

  async function send(fn: () => void | Promise<void>, clearNote: boolean) {
    setBusy(true); setFailure("");
    try {
      await fn();
      if (clearNote) setNote("");
    } catch (e) {
      // A 4xx says why in plain words (already decided, run finished). Anything else is worth a retry.
      setFailure(e instanceof ApiError && e.status >= 400 && e.status < 500 ? describe(e) : "Your decision didn't go through. Your note is kept. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function reject() {
    if (!note.trim()) return setNoteError("A note is required to reject.");
    setNoteError("");
    void send(() => onReject(note.trim()), true);
  }

  const body = (
    <div className="flex flex-col gap-3">
      {children}
      {forced ? (
        <p className="text-sm">{maxReworks === 1 ? "One rework used." : `${maxReworks} reworks used.`} Approve the latest output{onCancel ? ", or cancel the run" : ""}.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-note`} className="text-sm text-muted-foreground">Note (required to reject)</label>
          <Textarea id={`${id}-note`} value={note} placeholder="What should change?" aria-invalid={!!noteError} aria-describedby={noteError ? `${id}-err` : undefined}
            onChange={(e) => { setNote(e.target.value); if (noteError) setNoteError(""); }} />
          {noteError && <p id={`${id}-err`} role="alert" className="text-sm text-destructive">{noteError}</p>}
        </div>
      )}
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void send(onApprove, false)}>
          {busy ? <Loader2 className="animate-spin" /> : <Check />}{approveLabel}
        </Button>
        {!forced && <Button variant="outline" className="border-destructive text-destructive" disabled={busy} onClick={reject}>{rejectLabel}</Button>}
        {forced && onCancel && <Button variant="outline" className="border-destructive text-destructive" disabled={busy} onClick={() => setConfirmCancel(true)}>Cancel run</Button>}
      </div>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this run?</AlertDialogTitle>
            <AlertDialogDescription>Finished steps are kept. Remaining steps will not run.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep running</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmCancel(false); if (onCancel) void send(onCancel, false); }}>Cancel run</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );

  if (bare) return body;
  return (
    <Card className="border-accent bg-accent/40">
      <CardHeader className="flex items-center justify-between">
        <CardTitle className="text-xl">{title}</CardTitle>
        {rework !== undefined && <span className="text-sm text-muted-foreground">Rework {rework} of {maxReworks}</span>}
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
