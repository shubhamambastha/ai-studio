import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { WorkspaceHome } from "@/components/workspace-home";

const channels = [
  { href: "/youtube", title: "YouTube", sub: "Ideas, scripts, footage to rough cut" },
  { href: "/instagram", title: "Instagram", sub: "Hooks, captions, calls to action" },
];

export default function ContentStudioPage() {
  return (
    <WorkspaceHome
      title="Content Studio"
      kinds={["youtube", "instagram"]}
      blurb="Everything for your video and social content in one place. Nothing is published without your approval."
      intro={
        <nav aria-label="Channels" className="grid gap-4 sm:grid-cols-2">
          {channels.map((c) => (
            <Link key={c.href} href={c.href} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
              <Card className="transition-colors hover:bg-muted/50"><CardContent>
                <div className="flex items-center gap-2 text-headline">{c.title} <ArrowRight className="size-5" /></div>
                <div className="text-body text-muted-foreground">{c.sub}</div>
              </CardContent></Card>
            </Link>
          ))}
        </nav>
      }
    />
  );
}
