import { PageHeader } from "@/components/page-header";
import { PipelineEditor } from "@/components/pipeline-editor";

export default function NewPipelinePage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/pipelines" title="Create pipeline" />
      <PipelineEditor />
    </div>
  );
}
