import { Suspense } from "react";
import { notFound } from "next/navigation";

export const instant = false;

// Every section has its own page. Any other address gets the not-found card inside the app shell.
export default function Section({ params }: PageProps<"/[section]">) {
  return <Suspense><Missing params={params} /></Suspense>;
}

async function Missing({ params }: Pick<PageProps<"/[section]">, "params">): Promise<never> {
  await params; // a request-time value, so this isn't prerendered
  notFound();
}
