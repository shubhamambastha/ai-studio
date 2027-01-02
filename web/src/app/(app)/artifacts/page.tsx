import { PageHeader } from "@/components/page-header";
import { ArtifactsList } from "@/components/artifacts-list";

export default function ArtifactsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/artifacts" title="Artifacts" hint="Everything your pipelines produced." />
      <ArtifactsList />
    </div>
  );
}
