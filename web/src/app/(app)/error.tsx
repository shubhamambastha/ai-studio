"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

// Shown when any screen in the app fails to load. Says what happened and offers a retry.
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card className="mx-auto max-w-xl border-destructive/40"><CardContent className="flex flex-col items-start gap-3">
      <h1 role="alert" className="text-lg font-semibold">This screen couldn&apos;t load.</h1>
      <p className="text-sm text-muted-foreground">Something went wrong while loading it. Try again. If it keeps happening, check the execution history or the server logs.</p>
      <Button onClick={reset}>Try again</Button>
    </CardContent></Card>
  );
}
