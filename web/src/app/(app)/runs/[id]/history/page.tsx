import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RunHistory } from "@/components/run-history";

export const instant = false;

export default function HistoryPage({ params }: PageProps<"/runs/[id]/history">) {
  return <Suspense fallback={<PageSkeleton variant="detail" />}><History params={params} /></Suspense>;
}

async function History({ params }: Pick<PageProps<"/runs/[id]/history">, "params">) {
  return <RunHistory id={(await params).id} />;
}
