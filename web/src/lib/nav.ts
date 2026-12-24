import { Home, CheckCheck, Clapperboard, Boxes, Bot, ListTree, Workflow, FileText, FolderOpen, Brain, ScrollText, Settings, type LucideIcon } from "lucide-react";

export type NavItem = { title: string; href: string; icon: LucideIcon; children?: { title: string; href: string }[] };

export const nav: NavItem[] = [
  { title: "Home", href: "/", icon: Home },
  { title: "Approvals", href: "/approvals", icon: CheckCheck },
  {
    title: "Content Studio", href: "/content-studio", icon: Clapperboard,
    children: [{ title: "YouTube", href: "/youtube" }, { title: "Competitors", href: "/youtube/competitors" }, { title: "Instagram", href: "/instagram" }],
  },
  { title: "Product Studio", href: "/product-studio", icon: Boxes },
  { title: "Agents", href: "/agents", icon: Bot },
  { title: "Pipelines", href: "/pipelines", icon: ListTree },
  { title: "Runs", href: "/runs", icon: Workflow },
  { title: "Artifacts", href: "/artifacts", icon: FileText },
  { title: "Assets", href: "/assets", icon: FolderOpen },
  { title: "Memory", href: "/memory", icon: Brain },
  { title: "Audit log", href: "/audit-log", icon: ScrollText },
  { title: "Settings", href: "/settings", icon: Settings },
];

// flat list of every non-home route, for the placeholder pages
export const routes = nav.flatMap((n) => [n, ...(n.children ?? [])]).filter((n) => n.href !== "/");

// A nav item is active on its own page and on every page under it (for example /agents/ag1 under /agents).
export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

// The workspace shown in the top bar, from the current page.
export function workspaceFor(pathname: string) {
  if (isActive(pathname, "/youtube")) return "YouTube";
  if (isActive(pathname, "/instagram")) return "Instagram";
  if (isActive(pathname, "/product-studio")) return "Product Studio";
  if (isActive(pathname, "/content-studio")) return "Content Studio";
  return "All workspaces";
}
