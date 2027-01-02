import { PageHeader } from "@/components/page-header";
import { BackLink } from "@/components/nav-links";
import { DraftsLibrary } from "@/components/drafts-library";

export default function InstagramDraftsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/instagram" back={<BackLink href="/instagram">Instagram</BackLink>} title="Drafts" hint="Hooks, captions and calls to action made from your approved content." />
      <DraftsLibrary />
    </div>
  );
}
