import Link from "next/link";
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

// MOCK: the real sign-out calls POST /auth/logout, ends the session on the server, then lands here.
// Nothing is signed out in this shell, because there is no real session yet (Part 5, Step 3).
export default function LogoutPage() {
  return (
    <main className="grid min-h-svh place-items-center p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Layers className="size-8 text-primary" />
            <span className="text-xl font-semibold">AI Studio</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold">You&apos;re signed out</h1>
            <p className="text-muted-foreground">Your session has ended on this device. Runs in progress keep going, and anything waiting for your approval stays waiting.</p>
          </div>
          <Button nativeButton={false} render={<Link href="/login" />}>Sign in again</Button>
        </CardContent>
      </Card>
    </main>
  );
}
