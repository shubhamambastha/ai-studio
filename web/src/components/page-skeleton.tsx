import { Skeleton } from "@/components/ui/skeleton";

// Skeleton shown while a screen loads. Two shapes: a list screen, and a detail screen.
// The pulse stops when the system asks for reduced motion (see ui/skeleton.tsx).
export function PageSkeleton({ variant = "list" }: { variant?: "list" | "detail" }) {
  return (
    <div role="status" aria-busy="true" className="mx-auto flex max-w-5xl flex-col gap-4">
      <span className="sr-only">Loading…</span>
      {variant === "list" ? (
        <>
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
          <div className="flex gap-2"><Skeleton className="h-9 w-32" /><Skeleton className="h-9 w-32" /></div>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </>
      ) : (
        <>
          <Skeleton className="h-4 w-20" />
          <div className="flex items-center gap-3"><Skeleton className="h-8 w-64 max-w-full" /><Skeleton className="h-6 w-20 rounded-full" /></div>
          <Skeleton className="h-40 rounded-xl" />
          <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-44 rounded-xl" /><Skeleton className="h-44 rounded-xl" /></div>
        </>
      )}
    </div>
  );
}
