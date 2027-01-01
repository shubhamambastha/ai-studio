import { WorkspaceHome } from "@/components/workspace-home";

export default function ContentStudioPage() {
  return (
    <WorkspaceHome
      title="Content Studio"
      kinds={["youtube", "instagram"]}
      blurb="Everything for your video and social content in one place. Nothing is published without your approval."
    />
  );
}
