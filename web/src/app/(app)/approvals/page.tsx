import { ApprovalsList } from "@/components/approvals-list";

export default function ApprovalsPage() {
  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header>
        <h1 className="text-title">Approvals</h1>
        <p className="text-muted-foreground">Every decision waiting for you, oldest first.</p>
      </header>
      <ApprovalsList />
    </div>
  );
}
