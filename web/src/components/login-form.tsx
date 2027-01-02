"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Layers, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { login, loginMessage, safeNext } from "@/lib/auth";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? undefined;
  const expired = params.get("reason") === "expired";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!password) return setError("Enter your password.");
    setBusy(true); setError("");
    try {
      await login(password);
      router.replace(safeNext(next)); // back to where the owner was
      router.refresh();
    } catch (err) {
      setPassword("");
      setError(loginMessage(err)); // the lockout after repeated failures is the API's, so its message is shown as sent
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-svh place-items-center p-(--screen-margin)">
      <Card glow="blue" className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-6">
          <div className="flex items-center gap-2">
            <Layers className="size-8 text-primary" />
            <div>
              <h1 className="text-title">AI Studio</h1>
              <p className="text-body text-muted-foreground">Sign in to continue</p>
            </div>
          </div>

          {expired && <p role="status" className="rounded-lg bg-accent-soft px-4 py-2 text-body">Your session expired. Sign in to pick up where you left off.</p>}

          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="password" className="text-body font-semibold">Password</label>
              <Input id="password" type="password" autoComplete="current-password" autoFocus value={password}
                onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "pw-error" : undefined} />
              {error && <p id="pw-error" role="alert" className="text-body text-destructive">{error}</p>}
            </div>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Sign in</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
