import { BackLink } from "@/components/nav-links";
import { DraftsLibrary } from "@/components/drafts-library";

export default function InstagramDraftsPage() {
  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <div>
        <BackLink href="/instagram">Instagram</BackLink>
        <h1 className="mt-2 text-title">Drafts</h1>
        <p className="text-muted-foreground">Hooks, captions and calls to action made from your approved content.</p>
      </div>
      <DraftsLibrary />
    </div>
  );
}
