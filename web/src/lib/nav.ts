import { Home, CheckCheck, Clapperboard, Boxes, Bot, ListTree, Workflow, FileText, FolderOpen, Brain, ScrollText, Settings, type LucideIcon } from "lucide-react";

import type { Hue } from "@/lib/hues";

export type NavItem = { title: string; href: string; icon: LucideIcon; hue: Hue; daily?: boolean; children?: { title: string; href: string; brand: "youtube" | "instagram" }[] };

// `daily` places are shown larger in the sidebar; the rest support them. `hue` colours the tile here and on the screen itself.
export const nav: NavItem[] = [
  { title: "Home", href: "/", icon: Home, daily: true, hue: "blue" },
  { title: "Approvals", href: "/approvals", icon: CheckCheck, daily: true, hue: "yellow" },
  {
    title: "Content Studio", href: "/content-studio", icon: Clapperboard, daily: true, hue: "blue",
    children: [{ title: "YouTube", href: "/youtube", brand: "youtube" }, { title: "Instagram", href: "/instagram", brand: "instagram" }],
  },
  { title: "Product Studio", href: "/product-studio", icon: Boxes, daily: true, hue: "aqua" },
  { title: "Agents", href: "/agents", icon: Bot, hue: "blue" },
  { title: "Pipelines", href: "/pipelines", icon: ListTree, hue: "aqua" },
  { title: "Runs", href: "/runs", icon: Workflow, hue: "yellow" },
  { title: "Artifacts", href: "/artifacts", icon: FileText, hue: "red" },
  { title: "Assets", href: "/assets", icon: FolderOpen, hue: "blue" },
  { title: "Memory", href: "/memory", icon: Brain, hue: "aqua" },
  { title: "Audit log", href: "/audit-log", icon: ScrollText, hue: "yellow" },
  { title: "Settings", href: "/settings", icon: Settings, hue: "blue" },
];

// A nav item is active on its own page and on every page under it (for example /agents/ag1 under /agents).
export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

// Screens where the sidebar starts as icons, to leave room for charts.
export const isSlim = (pathname: string) => isActive(pathname, "/youtube/analytics");

// The workspace shown in the top bar, from the current page. Nothing on pages that cover them all.
export function workspaceFor(pathname: string) {
  if (isActive(pathname, "/youtube")) return "YouTube";
  if (isActive(pathname, "/instagram")) return "Instagram";
  if (isActive(pathname, "/product-studio")) return "Product Studio";
  if (isActive(pathname, "/content-studio")) return "Content Studio";
  return null;
}
