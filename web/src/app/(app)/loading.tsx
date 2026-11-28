import { Skeleton } from "@/components/ui/skeleton";

// Skeleton cards while a screen loads.
export default function Loading() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-64" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />)}
      </div>
      <Skeleton className="h-48" />
    </div>
  );
}
