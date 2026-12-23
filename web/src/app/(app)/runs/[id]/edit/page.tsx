import { notFound } from "next/navigation";
import { EditingWorkspace } from "@/components/editing-workspace";
import { demoRun, initialVersions, transcript } from "@/lib/mock-editing";

export const instant = false;
export const generateStaticParams = () => [{ id: demoRun.id }];

// The API has no editing workspace yet, so only the demo run has one. A real run's ID is not found here.
export default async function EditPage({ params }: PageProps<"/runs/[id]/edit">) {
  if ((await params).id !== demoRun.id) notFound();
  return <EditingWorkspace title={`${demoRun.name}: editing`} transcript={transcript} initialVersions={initialVersions} />;
}
