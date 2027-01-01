import { RunsList } from "@/components/runs-list";

export default function RunsPage() {
  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header>
        <h1 className="text-title">Runs</h1>
        <p className="text-muted-foreground">Every run across your workspaces, newest first.</p>
      </header>
      <RunsList />
    </div>
  );
}
