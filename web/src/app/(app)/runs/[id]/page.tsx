import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { LiveRun } from "@/components/run-live";

export const instant = false;

// The id is a database UUID, so nothing is prerendered: the params are read inside Suspense (cacheComponents).
export default function RunPage({ params }: PageProps<"/runs/[id]">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><Detail params={params} /></Suspense>;
}

async function Detail({ params }: Pick<PageProps<"/runs/[id]">, "params">) {
  return <LiveRun id={(await params).id} />;
}
