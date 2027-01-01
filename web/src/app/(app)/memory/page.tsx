import { MemoryView } from "@/components/memory-view";

export default function MemoryPage() {
  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header>
        <h1 className="text-title">Memory</h1>
        <p className="text-muted-foreground">What each workspace remembers. Edit or delete anything that is wrong.</p>
      </header>
      <MemoryView />
    </div>
  );
}
