import { PageHeader } from "@/components/page-header";
import { Inspiration } from "@/components/inspiration";
import { YouTubeTabs } from "@/components/youtube-tabs";

export default function InspirationPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/youtube" title="YouTube" hint="Save channels and videos you like, and see which ones took off. Pick up to 5 videos to get original ideas and a script." />
      <YouTubeTabs current="/youtube/inspiration" />
      <Inspiration />
    </div>
  );
}
