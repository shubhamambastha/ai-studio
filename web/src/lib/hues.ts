import type { WorkspaceSummary } from "@/lib/workspaces";

// The four chart colours, for glows, tiles, meters and live dots. Decoration only: the text beside them always says it too.
export type Hue = "red" | "blue" | "yellow" | "aqua";
export const hueBg: Record<Hue, string> = { red: "bg-chart-red", blue: "bg-chart-blue", yellow: "bg-chart-yellow", aqua: "bg-chart-aqua" };

/** Each workspace keeps one colour on every screen. */
export const workspaceHue: Record<WorkspaceSummary["kind"], Hue> = { youtube: "red", instagram: "yellow", product: "aqua" };
