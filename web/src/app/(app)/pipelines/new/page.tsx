import { PipelineEditor } from "@/components/pipeline-editor";

export default function NewPipelinePage() {
  return (
    <div className="flex flex-col gap-8">
      <header><h1 className="text-title">Create pipeline</h1></header>
      <PipelineEditor />
    </div>
  );
}
