import { WorkspaceHome } from "@/components/workspace-home";
import { YouTubeTabs } from "@/components/youtube-tabs";

export default function YouTubePage() {
  return (
    <WorkspaceHome
      title="YouTube"
      kinds={["youtube"]}
      blurb="Video ideas, scripts, and footage to rough cut. Nothing is published without your approval."
      intro={<YouTubeTabs current="/youtube" />}
    />
  );
}
