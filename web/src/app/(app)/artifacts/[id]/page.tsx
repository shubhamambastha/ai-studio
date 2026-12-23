import { Suspense } from "react";
import { ArtifactViewer } from "@/components/artifact-viewer";
import { PageSkeleton } from "@/components/page-skeleton";

export const instant = false;

export default function ArtifactPage({ params }: PageProps<"/artifacts/[id]">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><Viewer params={params} /></Suspense>;
}

async function Viewer({ params }: Pick<PageProps<"/artifacts/[id]">, "params">) {
  return <ArtifactViewer id={(await params).id} />;
}
