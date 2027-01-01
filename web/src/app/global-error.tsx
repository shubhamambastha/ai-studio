"use client";

import "./globals.css";
import { ErrorCard } from "@/components/error-card";

// Last resort: the root layout itself failed, so this page supplies its own <html> and <body>.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main className="grid min-h-svh place-items-center p-(--screen-margin)">
          <ErrorCard reset={reset} digest={error.digest} />
        </main>
      </body>
    </html>
  );
}
