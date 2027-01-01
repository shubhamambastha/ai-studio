import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PipelinesList } from "@/components/pipelines-list";

export default function PipelinesPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Pipelines</h1>
          <p className="text-muted-foreground">Pick a pipeline and give it input. Nothing leaves the app without your approval.</p>
        </div>
        <Button variant="outline" nativeButton={false} render={<Link href="/pipelines/new" />}><Plus /> Create pipeline</Button>
      </header>
      <PipelinesList filterable />
    </div>
  );
}
