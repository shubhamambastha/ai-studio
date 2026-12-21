import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PipelineDetail } from "@/components/pipelines-list";

export const instant = false;

// The id is a database UUID, so nothing is prerendered: the params are read inside Suspense (cacheComponents).
export default function PipelinePage({ params }: PageProps<"/pipelines/[id]">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><Detail params={params} /></Suspense>;
}

async function Detail({ params }: Pick<PageProps<"/pipelines/[id]">, "params">) {
  return <PipelineDetail id={(await params).id} />;
}
