import { notFound } from "next/navigation";
import { RunView } from "@/components/run-view";
import { run } from "@/lib/mock";

export const instant = false;
export const generateStaticParams = () => [{ id: run.id }];

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const { id } = await params;
  if (id !== run.id) notFound(); // mock: only one run until the API client exists (Step 2)
  return <RunView run={run} />;
}
