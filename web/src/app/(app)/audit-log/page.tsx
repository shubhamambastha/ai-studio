import { AuditTable } from "@/components/audit-table";

export default function AuditLogPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Audit log</h1>
        <p className="text-muted-foreground">A record of every significant action, newest first.</p>
      </header>
      <AuditTable />
    </div>
  );
}
