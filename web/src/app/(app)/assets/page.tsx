import { AssetsList } from "@/components/assets-list";

export default function AssetsPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Assets</h1>
        <p className="text-muted-foreground">Footage, audio, thumbnails and renders. The files stay on your NAS or Drive; this is the record of them.</p>
      </header>
      <AssetsList />
    </div>
  );
}
