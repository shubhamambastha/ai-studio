import { Suspense } from "react";
import { AgentEdit } from "@/components/agent-view";
import { PageSkeleton } from "@/components/page-skeleton";

export const instant = false;

export default function EditAgentPage({ params }: PageProps<"/agents/[id]/edit">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><Edit params={params} /></Suspense>;
}

async function Edit({ params }: Pick<PageProps<"/agents/[id]/edit">, "params">) {
  return <AgentEdit id={(await params).id} />;
}
