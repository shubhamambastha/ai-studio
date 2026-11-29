import { PipelinesList } from "@/components/pipelines-list";
import { pipelines } from "@/lib/mock-pipelines";

export default function PipelinesPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">Pipelines</h1>
        <p className="text-muted-foreground">Pick a pipeline and give it input. Nothing leaves the app without your approval.</p>
      </header>
      <PipelinesList pipelines={pipelines} filterable />
    </div>
  );
}
