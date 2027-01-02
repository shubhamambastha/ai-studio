import { PageHeader } from "@/components/page-header";
import { AssetsList } from "@/components/assets-list";

export default function AssetsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/assets" title="Assets" hint="Footage, audio, thumbnails and renders. The files stay on your NAS or Drive; this is the record of them." />
      <AssetsList />
    </div>
  );
}
