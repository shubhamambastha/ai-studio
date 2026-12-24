import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Competitors } from "@/components/competitors";

export default function CompetitorsPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div>
        <Link href="/youtube" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> YouTube</Link>
        <h1 className="mt-2 text-2xl font-semibold">Competitors</h1>
        <p className="text-muted-foreground">Follow rivals and channels you admire. Pick up to 5 of their videos to get original ideas and a script.</p>
      </div>
      <Competitors />
    </div>
  );
}
