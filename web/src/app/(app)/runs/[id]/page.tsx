import { RunView } from "@/components/run-view";
import { LiveRun } from "@/components/run-live";
import { runDetails } from "@/lib/mock";

export const instant = false;
export const generateStaticParams = () => Object.keys(runDetails).map((id) => ({ id }));

// ponytail: the demo runs ("run-1") stay because the dashboard and other demo screens still link to them. Every other id
// is a real run, read from the API. Drop the demo branch once those screens list real runs.
export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const { id } = await params;
  const demo = runDetails[id];
  return demo ? <RunView run={demo} /> : <LiveRun id={id} />;
}
