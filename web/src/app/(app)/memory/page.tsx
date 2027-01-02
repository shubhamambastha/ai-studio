import { PageHeader } from "@/components/page-header";
import { MemoryView } from "@/components/memory-view";

export default function MemoryPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/memory" title="Memory" hint="What each workspace remembers. Edit or delete anything that is wrong." />
      <MemoryView />
    </div>
  );
}
