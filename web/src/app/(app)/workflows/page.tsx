import { WorkflowsList } from "@/components/workflows-list";
import { runs } from "@/lib/mock-runs";

export default function WorkflowsPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">Workflows</h1>
        <p className="text-muted-foreground">Every run across your workspaces, newest first.</p>
      </header>
      <WorkflowsList items={runs} />
    </div>
  );
}
