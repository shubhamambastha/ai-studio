"use client";

import { TriangleAlert } from "lucide-react";
import { Tile } from "@/components/accents";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { describe, type ApiError } from "@/lib/api";

// What a list shows while its GET is in flight, and when it fails. `what` is plural: "agents", "runs".
export const Loading = ({ what, className = "h-32" }: { what: string; className?: string }) => (
  <div role="status" aria-busy="true"><span className="sr-only">Loading {what}…</span><Skeleton className={`${className} rounded-xl`} /></div>
);

export const LoadError = ({ what, error, reload }: { what: string; error: ApiError; reload: () => void }) => (
  <div className="flex flex-wrap items-center gap-4">
    <Tile hue="red" className="size-7"><TriangleAlert aria-hidden className="size-4" /></Tile>
    <p role="alert" className="flex-1 text-body">Couldn&apos;t load the {what}. {describe(error)}</p>
    <Button variant="outline" onClick={reload}>Try again</Button>
  </div>
);
