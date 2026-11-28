import { AgentEditor } from "@/components/agent-editor";
import { blankAgent } from "@/lib/mock-agent-config";
import { agents } from "@/lib/mock";

export default function NewAgentPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header><h1 className="text-2xl font-semibold">Create agent</h1></header>
      <AgentEditor initial={blankAgent} isNew enabled otherNames={agents.map((a) => a.name)} />
    </div>
  );
}
