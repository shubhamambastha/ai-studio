// Demo data: the API has no route for this yet. The screen says so (components/demo-notice.tsx).
// Mirrors the tables in docs/VIDEO-EDITING-EXPERIENCE.md: scenes with source timecodes, transcript segments, versions.
import { addVersion, applyProposal, makeProposal, type Line, type Scene, type Version } from "@/lib/editing";

/** The one demo run with an editing workspace. Real runs never link here. */
export const demoRun = { id: "run-1", name: "Home server tour" };
export const DURATION = 521; // 08:41

const scene = (n: number, start: number, end: number, summary: string, decisions: string[] = [], effects: string[] = [], broll: string[] = []): Scene =>
  ({ id: `s${n}`, n, start, end, summary, decisions, effects, broll, status: "unchanged" });

const base: Scene[] = [
  scene(1, 0, 42, "Intro: the home server project and what you will build", ["Keep the opening hook"], ["Title card"]),
  scene(2, 42, 130, "What a hypervisor does, and why Proxmox", ["Cut a repeated explanation"], [], ["Server rack, wide shot"]),
  scene(3, 130, 235, "Hardware tour: the rack, the NAS and the switch", [], ["Lower-third labels"], ["Rack close-up", "NAS drive bay"]),
  scene(4, 235, 330, "Setting up the first virtual machines", ["Speed up the install wait"], ["Zoom on the console"]),
  scene(5, 330, 435, "Private access with Tailscale", [], ["Animated network diagram"]),
  scene(6, 435, 521, "Wrap-up and what to build next", ["Add the call to action"], ["End card"]),
];

export const transcript: Line[] = [
  { id: "l1", sceneId: "s1", at: 2, text: "Today I am going to show you how I run my whole studio from a box in the hallway." },
  { id: "l2", sceneId: "s1", at: 24, text: "By the end you will have the same setup running on your own hardware." },
  { id: "l3", sceneId: "s2", at: 46, text: "A hypervisor lets one machine act like many smaller machines." },
  { id: "l4", sceneId: "s2", at: 88, text: "As I said, a hypervisor lets one machine act like many machines, so Proxmox is the layer I picked." },
  { id: "l5", sceneId: "s3", at: 134, text: "Here is the rack. Everything you see runs from this one switch." },
  { id: "l6", sceneId: "s3", at: 196, text: "The NAS holds all the footage and every render the system makes." },
  { id: "l7", sceneId: "s4", at: 240, text: "Now we create the first virtual machine. This part takes a minute." },
  { id: "l8", sceneId: "s4", at: 292, text: "While it installs, let me explain what the settings mean." },
  { id: "l9", sceneId: "s5", at: 336, text: "To reach all of this from anywhere, I use Tailscale." },
  { id: "l10", sceneId: "s5", at: 402, text: "No ports are open to the internet, and I never type a password on a stranger's network." },
  { id: "l11", sceneId: "s6", at: 440, text: "That is the whole setup. Next, we add the agents." },
  { id: "l12", sceneId: "s6", at: 486, text: "If this helped, pick one process this week and move it onto your own box." },
];

// V1 is the first plan. V2 already has two scenes changed, so version history has something to show.
const v1 = addVersion([], base, "First edit plan from the transcript", "Today 14:03");
const v2scenes = applyProposal(
  applyProposal(base, makeProposal("remove the repeated explanation in scene 2", base)),
  makeProposal("add a subtle zoom in scene 4", base),
);
export const initialVersions: Version[] = addVersion(v1, v2scenes, "Removed a repeat in scene 2, added a zoom in scene 4", "Today 14:20");
