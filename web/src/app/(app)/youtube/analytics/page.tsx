import { CreatorAnalytics } from "@/components/creator-analytics";
import { YouTubeTabs } from "@/components/youtube-tabs";

export default function AnalyticsPage() {
  return (
    <div className="flex flex-col gap-8">
      <CreatorAnalytics tabs={<YouTubeTabs current="/youtube/analytics" />} />
    </div>
  );
}
