import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { WorkspaceHome } from "@/components/workspace-home";

export default function InstagramPage() {
  return (
    <WorkspaceHome
      title="Instagram"
      kinds={["instagram"]}
      blurb="Approved content turned into hooks, captions and drafts. You publish manually."
      intro={
        <Link href="/instagram/drafts" className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
          <Card className="transition-colors hover:bg-muted/50"><CardContent>
            <div className="text-lg font-semibold">Drafts library →</div>
            <div className="text-sm text-muted-foreground">Hooks, captions and calls to action, ready to copy</div>
          </CardContent></Card>
        </Link>
      }
    />
  );
}
