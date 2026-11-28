import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

// Shown for a missing page, or a record that doesn't exist (a run, agent or artifact that was removed).
export function NotFoundCard() {
  return (
    <Card className="mx-auto w-full max-w-md">
      <CardContent className="flex flex-col items-start gap-4">
        <Compass className="size-8 text-primary" aria-hidden />
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold">We can&apos;t find that page</h1>
          <p className="text-muted-foreground">The link may be old, or the item may have been removed. Check the address, or go back to somewhere familiar.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button nativeButton={false} render={<Link href="/" />}>Go to the dashboard</Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/approvals" />}>Open approvals</Button>
        </div>
      </CardContent>
    </Card>
  );
}
