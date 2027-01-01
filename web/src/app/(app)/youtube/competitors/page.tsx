import { Competitors } from "@/components/competitors";
import { YouTubeTabs } from "@/components/youtube-tabs";

export default function CompetitorsPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">YouTube</h1>
        <p className="text-muted-foreground">Follow rivals and channels you admire. Pick up to 5 of their videos to get original ideas and a script.</p>
      </header>
      <YouTubeTabs current="/youtube/competitors" />
      <Competitors />
    </div>
  );
}
