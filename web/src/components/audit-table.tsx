"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError, Loading } from "@/components/load-state";
import { api, describe } from "@/lib/api";
import { midnight } from "@/lib/format";
import { useApi } from "@/lib/use-api";

// GET /audit-events (docs/api.md): newest first, a page at a time. `action` matches exactly or everything under it.
export type AuditEvent = { id: string; createdAt: string; actor: string; action: string; target: string | null; outcome: string; detail: Record<string, unknown> | null };
type Page = { items: AuditEvent[]; nextCursor: string | null };

const actions: [string, string][] = [
  ["auth", "Sign-ins"], ["approval", "Approvals"], ["run", "Runs"], ["agent", "Agents"], ["model", "Model changes"],
  ["memory", "Memory"], ["draft", "Instagram drafts"], ["integration", "Integrations"], ["external_action", "External actions"],
];
const selectCls = "h-11 rounded-lg border border-input bg-card px-2 text-body";
const bad = /fail|reject|locked|revert|unavailable/;
const csvCell = (s: string) => {
  // quote every cell, and neutralise spreadsheet formulas
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function AuditTable() {
  const [action, setAction] = useState("");
  const [range, setRange] = useState("");
  const query = `/audit-events?limit=100${action ? `&action=${action}` : ""}${range ? `&from=${midnight(Number(range))}` : ""}`;
  const first = useApi<Page>(query);
  const [more, setMore] = useState<{ query: string; items: AuditEvent[]; cursor: string | null }>({ query: "", items: [], cursor: null });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  // Older pages belong to the filters they were loaded with. Changing a filter starts again from its first page.
  const older = more.query === query ? more : null;
  const shown = [...(first.data?.items ?? []), ...(older?.items ?? [])];
  const cursor = older ? older.cursor : first.data?.nextCursor ?? null;
  const filtered = !!(action || range);

  async function loadOlder() {
    setBusy(true); setFailure("");
    try {
      const page = await api<Page>(`${query}&cursor=${encodeURIComponent(cursor!)}`);
      setMore({ query, items: [...(older?.items ?? []), ...page.items], cursor: page.nextCursor });
    } catch (e) { setFailure(describe(e)); } finally { setBusy(false); }
  }

  function exportCsv() {
    const rows = [["Time", "Actor", "Action", "Target", "Outcome"], ...shown.map((e) => [e.createdAt, e.actor, e.action, e.target ?? "", e.outcome])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "audit-log.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Action" className={selectCls} value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Action: all</option>
          {actions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Date" className={selectCls} value={range} onChange={(e) => setRange(e.target.value)}>
          <option value="">Date: all</option>
          <option value="0">Today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
        <Button variant="outline" className="ml-auto" onClick={exportCsv} disabled={!shown.length}><Download /> Export CSV</Button>
      </div>

      {first.loading ? <Loading what="audit log" /> : first.error ? <LoadError what="audit log" error={first.error} reload={first.reload} /> : (
      <Card glow="blue"><CardContent className="overflow-x-auto">
        {!shown.length ? (
          <p className="py-8 text-center text-muted-foreground">{filtered ? "No events match these filters." : "No events yet."}</p>
        ) : (
          <table className="w-full min-w-[640px] text-body">
            <thead className="text-left text-muted-foreground">
              <tr>{["Time", "Actor", "Action", "Target", "Outcome"].map((h) => <th key={h} className="pb-2 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className="border-t">
                  <td className="whitespace-nowrap py-4 pr-4 text-muted-foreground">{new Date(e.createdAt).toLocaleString()}</td>
                  <td className="pr-4">{e.actor}</td>
                  <td className="pr-4">{e.action}</td>
                  <td className="max-w-36 truncate pr-4 text-caption" title={e.target ?? ""}>{e.target ?? "–"}</td>
                  <td><Badge className={bad.test(e.outcome) ? "bg-destructive/15 text-destructive" : "bg-secondary text-secondary-foreground"}>{e.outcome}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent></Card>
      )}
      {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}
      {cursor && <Button variant="outline" className="self-start" disabled={busy} onClick={() => void loadOlder()}>{busy && <Loader2 className="animate-spin" />}Load older events</Button>}
      <p className="text-body text-muted-foreground">This log can&apos;t be edited or deleted.</p>
    </div>
  );
}
