import { notFound } from "next/navigation";
import { EditingWorkspace } from "@/components/editing-workspace";
import { runDetails } from "@/lib/mock";
import { initialVersions, transcript } from "@/lib/mock-editing";

export const instant = false;
// Only footage runs have an editing workspace. In this mock that is run-1.
const footageRuns = Object.values(runDetails).filter((r) => r.pipeline === "Footage to edit package");
export const generateStaticParams = () => footageRuns.map((r) => ({ id: r.id }));

export default async function EditPage({ params }: PageProps<"/runs/[id]/edit">) {
  const { id } = await params;
  const run = footageRuns.find((r) => r.id === id);
  if (!run) notFound();
  return <EditingWorkspace runId={run.id} title={`${run.name}: editing`} transcript={transcript} initialVersions={initialVersions} />;
}
