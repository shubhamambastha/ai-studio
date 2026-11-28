import { notFound } from "next/navigation";
import { AgentEditor } from "@/components/agent-editor";
import { findAgent, formFor } from "@/lib/mock-agent-config";
import { agents } from "@/lib/mock";

export const instant = false;
export const generateStaticParams = () => agents.map((a) => ({ id: a.id }));

export default async function EditAgentPage({ params }: PageProps<"/agents/[id]/edit">) {
  const { id } = await params;
  const agent = findAgent(id);
  if (!agent) notFound();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header><h1 className="text-2xl font-semibold">Edit {agent.name}</h1></header>
      <AgentEditor initial={formFor(agent)} isNew={false} enabled={agent.enabled} otherNames={agents.filter((a) => a.id !== id).map((a) => a.name)} />
    </div>
  );
}
