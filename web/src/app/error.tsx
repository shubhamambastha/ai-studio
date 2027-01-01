"use client";

import { ErrorCard } from "@/components/error-card";

// Screens outside the app shell: login, logout, onboarding.
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-svh place-items-center p-(--screen-margin)">
      <ErrorCard reset={reset} digest={error.digest} />
    </main>
  );
}
