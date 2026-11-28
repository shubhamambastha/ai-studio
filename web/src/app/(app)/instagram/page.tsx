import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { WorkspaceHome } from "@/components/workspace-home";
import { drafts } from "@/lib/mock-drafts";

export default function InstagramPage() {
  const review = drafts.filter((d) => d.status === "Needs review").length;
  const ready = drafts.filter((d) => d.status === "Approved").length;
  return (
    <WorkspaceHome
      title="Instagram"
      workspace="Instagram"
      blurb="Approved content turned into hooks, captions and drafts. You publish manually."
      intro={
        <Link href="/instagram/drafts" className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
          <Card className="transition-colors hover:bg-muted/50"><CardContent>
            <div className="text-lg font-semibold">Drafts library →</div>
            <div className="text-sm text-muted-foreground">{review} to review · {ready} approved and ready to post</div>
          </CardContent></Card>
        </Link>
      }
    />
  );
}
