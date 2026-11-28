import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { WorkspaceHome } from "@/components/workspace-home";

const channels = [
  { href: "/youtube", title: "YouTube", sub: "Ideas, scripts, footage to rough cut" },
  { href: "/instagram", title: "Instagram", sub: "Hooks, captions, reel drafts" },
];

export default function ContentStudioPage() {
  return (
    <WorkspaceHome
      title="Content Studio"
      workspace={["YouTube", "Instagram"]}
      blurb="Everything for your video and social content in one place. Nothing is published without your approval."
      intro={
        <nav aria-label="Channels" className="grid gap-4 sm:grid-cols-2">
          {channels.map((c) => (
            <Link key={c.href} href={c.href} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
              <Card className="transition-colors hover:bg-muted/50"><CardContent>
                <div className="text-lg font-semibold">{c.title} →</div>
                <div className="text-sm text-muted-foreground">{c.sub}</div>
              </CardContent></Card>
            </Link>
          ))}
        </nav>
      }
    />
  );
}
