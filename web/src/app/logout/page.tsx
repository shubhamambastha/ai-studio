import Link from "next/link";
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

// The sidebar calls POST /auth/logout first, then lands here.
export default function LogoutPage() {
  return (
    <main className="grid min-h-svh place-items-center p-(--screen-margin)">
      <Card glow="blue" className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-6">
          <div className="flex items-center gap-2">
            <Layers className="size-8 text-primary" />
            <span className="text-headline">AI Studio</span>
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-title">You&apos;re signed out</h1>
            <p className="text-muted-foreground">Your session has ended on this device. Runs in progress keep going, and anything waiting for your approval stays waiting.</p>
          </div>
          <Button nativeButton={false} render={<Link href="/login" />}>Sign in again</Button>
        </CardContent>
      </Card>
    </main>
  );
}
