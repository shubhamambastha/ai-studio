import { MemoryView } from "@/components/memory-view";
import { memories } from "@/lib/mock-memory";

export default function MemoryPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">Memory</h1>
        <p className="text-muted-foreground">What each workspace remembers. Edit or delete anything that is wrong.</p>
      </header>
      <MemoryView initial={memories} />
    </div>
  );
}
