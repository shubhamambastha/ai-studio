"use client";

import { ErrorCard } from "@/components/error-card";

// Any screen inside the app shell that fails to load. The sidebar and top bar stay.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorCard reset={reset} digest={error.digest} />;
}
