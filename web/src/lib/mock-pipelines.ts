// Static data for the Step 1 shell. The real shape comes from each pipeline's input schema (API, Step 5).
export type Field = { name: string; label: string; help: string; type: "text" | "textarea" | "select"; required?: boolean; options?: string[] };
export type Pipeline = {
  id: string; name: string; workspace: string; description: string; steps: string[];
  fields: Field[]; budget: { default: number; max: number }; missingKey?: string;
};

export const pipelines: Pipeline[] = [
  {
    id: "p1", name: "Ideas to script", workspace: "YouTube",
    description: "Turns a topic into ranked ideas, then a researched script.",
    steps: ["Ideas", "your pick", "research", "the script", "your approval"],
    budget: { default: 1, max: 3 },
    fields: [
      { name: "topic", label: "Topic", help: "What the video is about, in a sentence.", type: "text", required: true },
      { name: "audience", label: "Audience", help: "Who you are making it for.", type: "text" },
      { name: "length", label: "Length", help: "Target video length.", type: "select", options: ["Short (under 1 min)", "5-8 minutes", "10-15 minutes"] },
    ],
  },
  {
    id: "p2", name: "Footage to edit package", workspace: "YouTube",
    description: "Transcribes footage and proposes a rough cut for your approval.",
    steps: ["Transcribe", "cut plan", "your approval", "brand render", "upload to Drive"],
    budget: { default: 2, max: 5 },
    fields: [
      { name: "folder", label: "Footage folder", help: "Path on the NAS, for example /footage/home-server.", type: "text", required: true },
      { name: "notes", label: "Editing notes", help: "Anything the cut should keep or drop.", type: "textarea" },
    ],
  },
  {
    id: "p3", name: "PRD to tickets", workspace: "Products",
    description: "Writes a PRD and user stories, then creates ClickUp tickets after you approve.",
    steps: ["Research", "stack pick", "PRD", "your approval", "ClickUp tickets"],
    budget: { default: 1.5, max: 4 },
    missingKey: "ClickUp list is not set up.",
    fields: [{ name: "idea", label: "Product idea", help: "What you want to build and for whom.", type: "textarea", required: true }],
  },
  {
    id: "p4", name: "Repurpose to Instagram", workspace: "Instagram",
    description: "Turns an approved video or script into hooks, captions and reel drafts. You publish manually.",
    steps: ["Pick source", "hooks", "captions", "reel drafts", "your approval"],
    budget: { default: 0.5, max: 2 },
    fields: [
      { name: "source", label: "Source", help: "The approved script or video title to repurpose.", type: "text", required: true },
      { name: "format", label: "Format", help: "What to draft.", type: "select", options: ["Reel", "Carousel", "Both"] },
    ],
  },
];
