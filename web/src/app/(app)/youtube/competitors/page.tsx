import { Competitors } from "@/components/competitors";
import { YouTubeTabs } from "@/components/youtube-tabs";

export default function CompetitorsPage() {
  return (
    <div className="flex max-w-6xl flex-col gap-8">
      <header>
        <h1 className="text-title">YouTube</h1>
        <p className="text-muted-foreground">Follow rivals and channels you admire. Pick up to 5 of their videos to get original ideas and a script.</p>
      </header>
      <YouTubeTabs current="/youtube/competitors" />
      <Competitors />
    </div>
  );
}
