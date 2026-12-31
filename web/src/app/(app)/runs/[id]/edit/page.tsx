import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RunEdit } from "@/components/run-edit";

export const instant = false;

export default function EditPage({ params }: PageProps<"/runs/[id]/edit">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><Edit params={params} /></Suspense>;
}

async function Edit({ params }: Pick<PageProps<"/runs/[id]/edit">, "params">) {
  return <RunEdit id={(await params).id} />;
}
