import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { WorkspaceHome } from "@/components/workspace-home";

export default function YouTubePage() {
  return (
    <WorkspaceHome
      title="YouTube"
      kinds={["youtube"]}
      blurb="Video ideas, scripts, and footage to rough cut. Nothing is published without your approval."
      intro={
        <Link href="/youtube/competitors" className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
          <Card className="transition-colors hover:bg-muted/50"><CardContent>
            <div className="text-lg font-semibold">Competitors →</div>
            <div className="text-sm text-muted-foreground">Follow channels, see their top videos, and turn them into your own ideas</div>
          </CardContent></Card>
        </Link>
      }
    />
  );
}
