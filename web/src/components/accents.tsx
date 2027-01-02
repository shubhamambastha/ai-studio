import type { ReactNode } from "react";
import { Workflow, type LucideIcon } from "lucide-react";
import { BrandIcon } from "@/components/brand-icon";
import { Card, CardContent } from "@/components/ui/card";
import { hueBg, workspaceHue, type Hue } from "@/lib/hues";
import { cn } from "@/lib/utils";
import type { WorkspaceSummary } from "@/lib/workspaces";

// The pieces of the analytics look that every screen shares. The glow itself is the `glow` prop of Card.

/** A dot that pings while something is live. */
export const Pulse = ({ hue = "red", className }: { hue?: Hue; className?: string }) => (
  <span aria-hidden className={cn("relative flex size-2", className)}>
    <span className={cn("absolute inset-0 rounded-full motion-safe:animate-ping", hueBg[hue])} />
    <span className={cn("relative size-2 rounded-full", hueBg[hue])} />
  </span>
);

/** A tinted square behind an icon. */
export const Tile = ({ hue, className, children }: { hue: Hue; className?: string; children: ReactNode }) => (
  <span className={cn("relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-md bg-muted", className)}>
    <span aria-hidden className={cn("absolute inset-0 opacity-30", hueBg[hue])} />
    <span className="relative">{children}</span>
  </span>
);

/** A workspace's mark on its colour. Without a workspace (still loading, or deleted), a plain run icon. */
export const WorkspaceTile = ({ kind }: { kind?: WorkspaceSummary["kind"] }) => (
  <Tile hue={kind ? workspaceHue[kind] : "blue"}>{kind ? <BrandIcon id={kind} /> : <Workflow aria-hidden className="size-5" />}</Tile>
);

/** Something that belongs to a workspace, such as an agent: its own icon on the workspace's colour. */
export const IconTile = ({ icon: Icon, kind }: { icon: LucideIcon; kind?: WorkspaceSummary["kind"] }) => (
  <Tile hue={kind ? workspaceHue[kind] : "blue"}><Icon aria-hidden className="size-5" /></Tile>
);

/** What a list shows when it has nothing yet. */
export const Empty = ({ icon: Icon, hue = "blue", children }: { icon: LucideIcon; hue?: Hue; children: ReactNode }) => (
  <Card glow={hue}><CardContent className="flex flex-col items-center gap-4 py-12 text-center text-muted-foreground"><Tile hue={hue}><Icon aria-hidden className="size-5" /></Tile>{children}</CardContent></Card>
);

/** A share from 0 to 1 as a bar. The figure is always written beside it. */
export const Meter = ({ share, hue = "red" }: { share: number; hue?: Hue }) => (
  <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", hueBg[hue])} style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }} /></div>
);

/** One key figure. */
export const StatCard = ({ label, hue, live, hint, children }: { label: string; hue: Hue; live?: boolean; hint?: ReactNode; children: ReactNode }) => (
  <Card glow={hue}>
    <CardContent className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-body text-muted-foreground">{label}{live && <Pulse hue={hue} />}</h2>
      <p className="text-title tabular-nums">{children}</p>
      {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
    </CardContent>
  </Card>
);
