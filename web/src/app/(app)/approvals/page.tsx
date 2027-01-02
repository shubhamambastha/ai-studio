import { PageHeader } from "@/components/page-header";
import { ApprovalsList } from "@/components/approvals-list";

export default function ApprovalsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/approvals" title="Approvals" hint="Every decision waiting for you, oldest first." />
      <ApprovalsList />
    </div>
  );
}
