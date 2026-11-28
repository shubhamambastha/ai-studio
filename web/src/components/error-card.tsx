"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

// What the owner sees when a screen fails to load. Plain words and a retry. Never a stack trace or raw error text.
// The digest is a short reference for the server logs, so it is safe to show behind "Show details".
export function ErrorCard({ reset, digest }: { reset: () => void; digest?: string }) {
  return (
    <Card className="mx-auto w-full max-w-md border-destructive/40">
      <CardContent className="flex flex-col items-start gap-4">
        <TriangleAlert className="size-8 text-destructive" aria-hidden />
        <div className="flex flex-col gap-1.5">
          <h1 role="alert" className="text-2xl font-semibold">This screen couldn&apos;t load</h1>
          <p className="text-muted-foreground">Something went wrong on our side while loading it. Your work and your runs are safe. Try again, and if it keeps happening, check that the server is running.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={reset}>Try again</Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>Go to the dashboard</Button>
        </div>
        {digest && (
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">Show details</summary>
            <p className="mt-1">Reference for the server logs: <code>{digest}</code></p>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
