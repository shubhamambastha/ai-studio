import { PipelineEditor } from "@/components/pipeline-editor";

export default function NewPipelinePage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Create pipeline</h1></header>
      <PipelineEditor />
    </div>
  );
}
