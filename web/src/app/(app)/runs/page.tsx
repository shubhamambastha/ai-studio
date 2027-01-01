import { RunsList } from "@/components/runs-list";

export default function RunsPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Runs</h1>
        <p className="text-muted-foreground">Every run across your workspaces, newest first.</p>
      </header>
      <RunsList />
    </div>
  );
}
