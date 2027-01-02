import { PageHeader } from "@/components/page-header";
import { AuditTable } from "@/components/audit-table";

export default function AuditLogPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/audit-log" title="Audit log" hint="A record of every significant action, newest first." />
      <AuditTable />
    </div>
  );
}
