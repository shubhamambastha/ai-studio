"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { AuditEvent } from "@/lib/mock-audit";

const selectCls = "h-9 rounded-lg border border-input bg-card px-3 text-sm";
const tone = (o: AuditEvent["outcome"]) =>
  o === "Failed" || o === "Rejected" ? "bg-destructive/15 text-destructive" : "bg-secondary text-secondary-foreground";
const csvCell = (s: string) => {
  // quote every cell, and neutralise spreadsheet formulas
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function AuditTable({ events }: { events: AuditEvent[] }) {
  const [action, setAction] = useState("");
  const [range, setRange] = useState("");

  const shown = events.filter((e) => (!action || e.action === action) && (range === "" || e.daysAgo <= Number(range)));

  function exportCsv() {
    const rows = [["Time", "Action", "Target", "Outcome"], ...shown.map((e) => [e.time, e.action, e.target, e.outcome])];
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
          {[...new Set(events.map((e) => e.action))].map((a) => <option key={a}>{a}</option>)}
        </select>
        <select aria-label="Date" className={selectCls} value={range} onChange={(e) => setRange(e.target.value)}>
          <option value="">Date: all</option>
          <option value="0">Today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
        <Button variant="outline" className="ml-auto" onClick={exportCsv} disabled={!shown.length}><Download /> Export CSV</Button>
      </div>

      <Card><CardContent className="overflow-x-auto">
        {!shown.length ? (
          <p className="py-8 text-center text-muted-foreground">{events.length ? "No events match these filters." : "No events yet."}</p>
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>{["Time", "Action", "Target", "Outcome"].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className="border-t">
                  <td className="whitespace-nowrap py-3 text-muted-foreground">{e.time}</td>
                  <td>{e.action}</td>
                  <td>{e.target}</td>
                  <td><Badge className={tone(e.outcome)}>{e.outcome}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent></Card>
      <p className="text-sm text-muted-foreground">This log can&apos;t be edited or deleted.</p>
    </div>
  );
}
