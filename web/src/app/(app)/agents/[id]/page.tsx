import { Suspense } from "react";
import { AgentDetail } from "@/components/agent-view";
import { PageSkeleton } from "@/components/page-skeleton";

export const instant = false;

// The id is a database UUID, so nothing is prerendered: the params are read inside Suspense (cacheComponents).
export default function AgentDetailPage({ params }: PageProps<"/agents/[id]">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><Detail params={params} /></Suspense>;
}

async function Detail({ params }: Pick<PageProps<"/agents/[id]">, "params">) {
  return <AgentDetail id={(await params).id} />;
}
