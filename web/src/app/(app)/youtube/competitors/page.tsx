import { PageHeader } from "@/components/page-header";
import { Competitors } from "@/components/competitors";
import { YouTubeTabs } from "@/components/youtube-tabs";

export default function CompetitorsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/youtube" title="YouTube" hint="Follow rivals and channels you admire. Pick up to 5 of their videos to get original ideas and a script." />
      <YouTubeTabs current="/youtube/competitors" />
      <Competitors />
    </div>
  );
}
