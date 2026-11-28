import { notFound } from "next/navigation";
import { ArtifactViewer } from "@/components/artifact-viewer";
import { artifacts } from "@/lib/mock-artifacts";

export const instant = false;
export const generateStaticParams = () => artifacts.map((a) => ({ id: a.id }));

export default async function ArtifactPage({ params }: PageProps<"/artifacts/[id]">) {
  const { id } = await params;
  const a = artifacts.find((x) => x.id === id);
  if (!a) notFound();
  return <ArtifactViewer a={a} />;
}
