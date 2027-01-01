import { Home, CheckCheck, Clapperboard, Boxes, Bot, ListTree, Workflow, FileText, FolderOpen, Brain, ScrollText, Settings, type LucideIcon } from "lucide-react";

export type NavItem = { title: string; href: string; icon: LucideIcon; daily?: boolean; children?: { title: string; href: string; brand: "youtube" | "instagram" }[] };

// `daily` places are shown larger in the sidebar; the rest support them.
export const nav: NavItem[] = [
  { title: "Home", href: "/", icon: Home, daily: true },
  { title: "Approvals", href: "/approvals", icon: CheckCheck, daily: true },
  {
    title: "Content Studio", href: "/content-studio", icon: Clapperboard, daily: true,
    children: [{ title: "YouTube", href: "/youtube", brand: "youtube" }, { title: "Instagram", href: "/instagram", brand: "instagram" }],
  },
  { title: "Product Studio", href: "/product-studio", icon: Boxes, daily: true },
  { title: "Agents", href: "/agents", icon: Bot },
  { title: "Pipelines", href: "/pipelines", icon: ListTree },
  { title: "Runs", href: "/runs", icon: Workflow },
  { title: "Artifacts", href: "/artifacts", icon: FileText },
  { title: "Assets", href: "/assets", icon: FolderOpen },
  { title: "Memory", href: "/memory", icon: Brain },
  { title: "Audit log", href: "/audit-log", icon: ScrollText },
  { title: "Settings", href: "/settings", icon: Settings },
];

// A nav item is active on its own page and on every page under it (for example /agents/ag1 under /agents).
export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

// Screens where the sidebar shrinks to icons, to leave room for charts.
export const isSlim = (pathname: string) => isActive(pathname, "/youtube/analytics");

// The workspace shown in the top bar, from the current page. Nothing on pages that cover them all.
export function workspaceFor(pathname: string) {
  if (isActive(pathname, "/youtube")) return "YouTube";
  if (isActive(pathname, "/instagram")) return "Instagram";
  if (isActive(pathname, "/product-studio")) return "Product Studio";
  if (isActive(pathname, "/content-studio")) return "Content Studio";
  return null;
}
