import { ApprovalsList } from "@/components/approvals-list";

export default function ApprovalsPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Approvals</h1>
        <p className="text-muted-foreground">Every decision waiting for you, oldest first.</p>
      </header>
      <ApprovalsList />
    </div>
  );
}
