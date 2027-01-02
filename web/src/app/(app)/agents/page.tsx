import Link from "next/link";
import { Plus } from "lucide-react";
import { AgentsList } from "@/components/agents-list";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export default function AgentsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/agents" title="Agents" hint="Who does the work in each pipeline.">
        <Button nativeButton={false} render={<Link href="/agents/new" />}><Plus /> Create agent</Button>
      </PageHeader>
      <AgentsList />
    </div>
  );
}
