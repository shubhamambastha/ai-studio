import { Bell, Boxes, ChartNoAxesCombined } from "lucide-react";
import type { Integration } from "@/lib/integrations";
import { cn } from "@/lib/utils";
import type { WorkspaceSummary } from "@/lib/workspaces";

// Other companies' marks, which Lucide doesn't carry. With the analytics chart, the only hand-written SVGs in the app; their colours are roles in globals.css.
const logos = {
  youtube: [["fill-brand-youtube", "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"]],
  instagram: [["fill-brand-instagram", "M7 0h10a7 7 0 0 1 7 7v10a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V7a7 7 0 0 1 7-7zm0 2.2A4.8 4.8 0 0 0 2.2 7v10A4.8 4.8 0 0 0 7 21.800h10a4.8 4.8 0 0 0 4.8-4.800V7A4.8 4.8 0 0 0 17 2.200zM12 5.800a6.2 6.2 0 1 1 0 12.4 6.2 6.2 0 0 1 0-12.400zm0 2.200a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm6.4-3.800a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.800z"]],
  google_drive: [["fill-brand-drive-green", "M7.7 2 0 15.4 3.9 22 11.7 8.700z"], ["fill-brand-drive-yellow", "M8.4 2h7.700L24 15.400h-7.800z"], ["fill-brand-drive-blue", "M8.5 16.200H24L20.1 22.500H4.800z"]],
  clickup: [["fill-brand-clickup", "M2 18.439l3.69-2.828c1.961 2.56 4.044 3.739 6.363 3.739 2.307 0 4.33-1.166 6.203-3.704L22 18.405C19.298 22.065 15.941 24 12.053 24 8.178 24 4.788 22.078 2 18.439zM12.04 6.15l-6.568 5.66-3.036-3.52L12.055 0l9.543 8.296-3.05 3.509z"]],
} as const;

/** A workspace's or integration's mark. Always next to its name, so it is hidden from screen readers. */
export function BrandIcon({ id, className }: { id: WorkspaceSummary["kind"] | Integration["id"]; className?: string }) {
  if (id === "product") return <Boxes aria-hidden className={cn("size-5 shrink-0", className)} />;
  if (id === "notifications") return <Bell aria-hidden className={cn("size-5 shrink-0", className)} />;
  if (id === "vidiq") return <ChartNoAxesCombined aria-hidden className={cn("size-5 shrink-0", className)} />;
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-5 shrink-0", className)}>
      {logos[id === "youtube_analytics" ? "youtube" : id].map(([fill, d]) => <path key={fill} className={fill} fillRule="evenodd" d={d} />)}
    </svg>
  );
}
