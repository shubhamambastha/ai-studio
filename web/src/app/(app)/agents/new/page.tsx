import { AgentEditor, blankForm } from "@/components/agent-editor";

export default function NewAgentPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Create agent</h1></header>
      <AgentEditor initial={blankForm} />
    </div>
  );
}
