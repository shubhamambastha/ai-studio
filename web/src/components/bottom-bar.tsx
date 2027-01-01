"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckCheck, Ellipsis, Home, Workflow } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { isActive } from "@/lib/nav";
import { usePendingApprovals } from "@/lib/workspaces";
import { cn } from "@/lib/utils";

const tabs = [
  { title: "Home", href: "/", icon: Home },
  { title: "Approvals", href: "/approvals", icon: CheckCheck },
  { title: "Runs", href: "/runs", icon: Workflow },
];
// Per docs/ui-screens.md, More holds these four.
const more = [
  { title: "Artifacts", href: "/artifacts" },
  { title: "Memory", href: "/memory" },
  { title: "Audit log", href: "/audit-log" },
  { title: "Settings", href: "/settings" },
];

// Phone navigation. Hidden from the md breakpoint up, where the sidebar takes over.
export function BottomBar() {
  const pathname = usePathname();
  const pending = usePendingApprovals();
  const item = "relative flex flex-col items-center gap-0 py-2 text-caption focus-visible:outline-2 focus-visible:outline-ring";
  const moreActive = more.some((m) => isActive(pathname, m.href));

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 glass border-t md:hidden">
      {tabs.map(({ title, href, icon: Icon }) => {
        const badge = href === "/approvals" ? pending : undefined;
        const active = isActive(pathname, href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(item, active ? "font-semibold text-foreground [&_svg]:text-primary" : "text-muted-foreground")}>
            <Icon className="size-5" />
            {title}
            {badge ? <span aria-label={`${badge} waiting`} className="absolute right-[28%] top-1 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-caption font-semibold text-primary-foreground">{badge}</span> : null}
          </Link>
        );
      })}
      <DropdownMenu>
        <DropdownMenuTrigger className={cn(item, moreActive ? "font-semibold text-foreground [&_svg]:text-primary" : "text-muted-foreground")}>
          <Ellipsis className="size-5" />More
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end">
          {more.map((m) => <DropdownMenuItem key={m.href} render={<Link href={m.href} />}>{m.title}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}
