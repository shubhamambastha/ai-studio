import { ArtifactsList } from "@/components/artifacts-list";

export default function ArtifactsPage() {
  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header>
        <h1 className="text-title">Artifacts</h1>
        <p className="text-muted-foreground">Everything your pipelines produced.</p>
      </header>
      <ArtifactsList />
    </div>
  );
}
