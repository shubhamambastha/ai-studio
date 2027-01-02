import { PageHeader } from "@/components/page-header";
import { RunsList } from "@/components/runs-list";

export default function RunsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/runs" title="Runs" hint="Every run across your workspaces, newest first." />
      <RunsList />
    </div>
  );
}
