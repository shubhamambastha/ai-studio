import { notFound } from "next/navigation";
import { RunView } from "@/components/run-view";
import { runDetails } from "@/lib/mock";

export const instant = false;
export const generateStaticParams = () => Object.keys(runDetails).map((id) => ({ id }));

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const { id } = await params;
  const run = runDetails[id];
  if (!run) notFound(); // mock: only some runs have a detail page until the API client exists (Step 2)
  return <RunView run={run} />;
}
