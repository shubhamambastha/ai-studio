import { NotFoundCard } from "@/components/not-found-card";

// Outside the app shell: addresses that match no page at all.
export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center p-(--screen-margin)">
      <NotFoundCard />
    </main>
  );
}
