import { AuditTable } from "@/components/audit-table";

export default function AuditLogPage() {
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <header>
        <h1 className="text-title">Audit log</h1>
        <p className="text-muted-foreground">A record of every significant action, newest first.</p>
      </header>
      <AuditTable />
    </div>
  );
}
