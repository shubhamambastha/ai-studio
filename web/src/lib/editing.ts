// Pure logic for the editing workspace mock. Nothing here touches the DOM, so it is easy to test.
// The real Editing Agent turns a request into a structured edit plan on the server (docs/VIDEO-EDITING-EXPERIENCE.md).

export type SceneStatus = "unchanged" | "modified" | "pending review" | "approved";

export type Scene = {
  id: string; n: number; start: number; end: number; summary: string;
  decisions: string[]; effects: string[]; broll: string[]; status: SceneStatus;
};
export type Line = { id: string; sceneId: string; at: number; text: string };
export type Version = { id: string; n: number; createdAt: string; summary: string; scenes: Scene[] };
export type Proposal = { request: string; action: string; affected: string[]; changes: string[] };

export const clock = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

export const sceneAt = (scenes: Scene[], sec: number) => scenes.find((s) => sec >= s.start && sec < s.end) ?? scenes[scenes.length - 1];

// Order matters: the first match wins.
const ACTIONS: [string, RegExp, (where: string) => string][] = [
  ["Remove", /\b(remove|delete|cut out|drop)\b/i, (w) => `Remove the repeated part of ${w}`],
  ["Shorten", /\b(shorter|shorten|tighten|trim|pacing)\b/i, (w) => `Tighten ${w} and speed up the pacing`],
  ["Add zoom", /\b(zoom)\b/i, (w) => `Add a subtle zoom in ${w}`],
  ["Add B-roll", /\b(b-?roll|footage of|show)\b/i, (w) => `Insert B-roll in ${w}`],
  ["Add graphic", /\b(graphic|diagram|animation|animated)\b/i, (w) => `Add an animated graphic after ${w}`],
  ["Improve captions", /\b(caption|subtitle)\b/i, (w) => `Make the captions cleaner in ${w}`],
  ["Highlight", /\b(highlight|emphasi[sz]e|emphasis)\b/i, (w) => `Highlight the key phrase in ${w}`],
];

// Turns a request into a proposal the owner approves before anything runs.
// Which scenes it touches: "scene 3" in the text, else the selected scene, else scene 1.
export function makeProposal(request: string, scenes: Scene[], selectedSceneId?: string): Proposal {
  const text = request.trim();
  const mentioned = [...text.matchAll(/\bscenes?\s+(\d+)(?:\s*(?:,|and|&)\s*(\d+))?/gi)]
    .flatMap((m) => [m[1], m[2]].filter(Boolean).map(Number))
    .map((n) => scenes.find((s) => s.n === n)?.id)
    .filter((id): id is string => !!id);
  const affected = mentioned.length ? [...new Set(mentioned)] : [selectedSceneId ?? scenes[0].id];
  const [action, , describe] = ACTIONS.find(([, re]) => re.test(text)) ?? ["Edit", /./, (w: string) => `Update ${w} as asked`];
  const changes = affected.map((id) => describe(`scene ${scenes.find((s) => s.id === id)!.n}`));
  return { request: text, action, affected, changes };
}

// Returns new scenes. The input is never changed, because older versions must stay as they were.
export function applyProposal(scenes: Scene[], p: Proposal): Scene[] {
  return scenes.map((s) => {
    const i = p.affected.indexOf(s.id);
    return i < 0 ? s : { ...s, status: "modified", decisions: [...s.decisions, p.changes[i]] };
  });
}

// A new version is always added to the end. Nothing is deleted or overwritten.
export function addVersion(versions: Version[], scenes: Scene[], summary: string, createdAt: string): Version[] {
  const n = versions.length + 1;
  return [...versions, { id: `v${n}`, n, createdAt, summary, scenes }];
}
