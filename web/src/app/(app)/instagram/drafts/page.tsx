import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DraftsLibrary } from "@/components/drafts-library";
import { drafts } from "@/lib/mock-drafts";

export default function InstagramDraftsPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <Link href="/instagram" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Instagram</Link>
        <h1 className="mt-2 text-2xl font-semibold">Drafts</h1>
        <p className="text-muted-foreground">Hooks, captions and reel drafts made from your approved content.</p>
      </div>
      <DraftsLibrary initial={drafts} />
    </div>
  );
}
