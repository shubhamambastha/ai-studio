import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PipelineEdit } from "@/components/pipeline-editor";

export const instant = false;

export default function EditPipelinePage({ params }: PageProps<"/pipelines/[id]/edit">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><Edit params={params} /></Suspense>;
}

async function Edit({ params }: Pick<PageProps<"/pipelines/[id]/edit">, "params">) {
  return <PipelineEdit id={(await params).id} />;
}
