import { ArtifactsList } from "@/components/artifacts-list";
import { artifacts } from "@/lib/mock-artifacts";

export default function ArtifactsPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">Artifacts</h1>
        <p className="text-muted-foreground">Everything your pipelines produced.</p>
      </header>
      <ArtifactsList items={artifacts} />
    </div>
  );
}
