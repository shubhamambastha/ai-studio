import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { PipelinesList } from "@/components/pipelines-list";

export default function PipelinesPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/pipelines" title="Pipelines" hint="Pick a pipeline and give it input. Nothing leaves the app without your approval.">
        <Button variant="outline" nativeButton={false} render={<Link href="/pipelines/new" />}><Plus /> Create pipeline</Button>
      </PageHeader>
      <PipelinesList filterable />
    </div>
  );
}
