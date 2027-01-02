"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { workspaceFor } from "@/lib/nav";
import { useNotices } from "@/lib/notifications";

// Shows the current workspace and a bell for new approvals and failures.
export function TopBar() {
  const pathname = usePathname();
  const { isMobile, open, openMobile } = useSidebar();
  const { items: notices, ready, failed } = useNotices();
  const count = notices.length;

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-4 glass border-b px-(--screen-margin)">
      <SidebarTrigger className="-ml-2 not-hover:aria-expanded:bg-transparent" aria-expanded={isMobile ? openMobile : open} />
      <span className="mr-auto font-semibold">{workspaceFor(pathname)}</span>
      <ThemeToggle />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={count ? `Notifications, ${count} new` : "Notifications"}
          className="relative -mr-2 grid size-11 place-items-center rounded-lg hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Bell className="size-5" />
          {count > 0 && <span className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-caption font-semibold text-primary-foreground">{count}</span>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          {notices.length ? notices.map((n) => (
            <DropdownMenuItem key={n.id} render={<Link href={n.href} />}>
              <span className={n.kind === "failure" ? "text-destructive" : undefined}>{n.text}</span>
            </DropdownMenuItem>
          )) : ready && <DropdownMenuItem disabled>You&apos;re all caught up.</DropdownMenuItem>}
          {failed ? <DropdownMenuItem disabled>Couldn&apos;t load every notification.</DropdownMenuItem> : !ready && <DropdownMenuItem disabled>Loading…</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
