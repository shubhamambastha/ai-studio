"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Layers, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LOCKOUT_SECONDS, MAX_ATTEMPTS, mockLogin, safeNext } from "@/lib/auth-mock";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? undefined;
  const expired = params.get("reason") === "expired";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(0);

  const remaining = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const locked = remaining > 0;

  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [lockedUntil]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (locked || busy) return;
    if (!password) return setError("Enter your password.");
    setBusy(true); setError("");
    const { ok } = await mockLogin(password);
    setBusy(false);
    if (ok) return router.push(safeNext(next));
    const n = failures + 1;
    setPassword("");
    if (n >= MAX_ATTEMPTS) {
      setFailures(0); setLockedUntil(Date.now() + LOCKOUT_SECONDS * 1000); setError("");
    } else {
      setFailures(n); setError("Wrong password."); // generic on purpose: no hint
    }
  }

  const mmss = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;

  return (
    <main className="grid min-h-svh place-items-center p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Layers className="size-8 text-primary" />
            <div className="leading-tight">
              <h1 className="text-xl font-semibold">AI Studio</h1>
              <p className="text-sm text-muted-foreground">Sign in to continue</p>
            </div>
          </div>

          {expired && <p role="status" className="rounded-lg bg-accent px-3 py-2 text-sm">Your session expired. Sign in to pick up where you left off.</p>}

          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-sm font-medium">Password</label>
              <Input id="password" type="password" autoComplete="current-password" autoFocus value={password} disabled={locked}
                onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "pw-error" : locked ? "pw-locked" : undefined} />
              {error && <p id="pw-error" role="alert" className="text-sm text-destructive">{error}</p>}
              {locked && <p id="pw-locked" role="alert" className="text-sm text-destructive">Too many attempts. Try again in {mmss}.</p>}
            </div>
            <Button type="submit" disabled={locked || busy}>{busy && <Loader2 className="animate-spin" />}Sign in</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
