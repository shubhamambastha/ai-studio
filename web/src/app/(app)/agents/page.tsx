import Link from "next/link";
import { Plus } from "lucide-react";
import { AgentsList } from "@/components/agents-list";
import { Button } from "@/components/ui/button";

export default function AgentsPage() {
  return (
    <div className="flex max-w-6xl flex-col gap-8">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-title">Agents</h1>
          <p className="text-muted-foreground">Who does the work in each pipeline.</p>
        </div>
        <Button nativeButton={false} render={<Link href="/agents/new" />}><Plus /> Create agent</Button>
      </header>
      <AgentsList />
    </div>
  );
}
