import { PageHeader } from "@/components/page-header";
import { AgentEditor, blankForm } from "@/components/agent-editor";

export default function NewAgentPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/agents" title="Create agent" />
      <AgentEditor initial={blankForm} />
    </div>
  );
}
