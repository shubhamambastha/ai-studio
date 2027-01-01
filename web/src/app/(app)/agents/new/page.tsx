import { AgentEditor, blankForm } from "@/components/agent-editor";

export default function NewAgentPage() {
  return (
    <div className="flex flex-col gap-8">
      <header><h1 className="text-title">Create agent</h1></header>
      <AgentEditor initial={blankForm} />
    </div>
  );
}
