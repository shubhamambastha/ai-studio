"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronsUpDown, Layers, LogOut } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuBadge,
  SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ModelStatus } from "@/components/model-status";
import { logout } from "@/lib/auth";
import { isActive, nav } from "@/lib/nav";
import { usePendingApprovals } from "@/lib/workspaces";

export function AppSidebar() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const close = () => setOpenMobile(false);
  const router = useRouter();
  const pending = usePendingApprovals();

  async function signOut() {
    close();
    try { await logout(); } catch { /* the session is dropped on the next request either way */ }
    router.push("/logout");
  }

  return (
    <Sidebar>
      <SidebarHeader className="flex-row items-center gap-3 p-4">
        <Layers className="size-8 text-sidebar-primary" />
        <div className="leading-tight">
          <div className="text-lg font-semibold">AI Studio</div>
          <div className="text-xs text-sidebar-foreground/70">Self-Hosted</div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu className="p-2">
          {nav.map(({ title, href, icon: Icon, children }) => (
            <SidebarMenuItem key={href}>
              <SidebarMenuButton
                size="lg"
                isActive={isActive(pathname, href)}
                render={<Link href={href} onClick={close} />}
              >
                <Icon /> {title}
              </SidebarMenuButton>
              {href === "/approvals" && pending ? <SidebarMenuBadge className="bg-accent text-accent-foreground">{pending}</SidebarMenuBadge> : null}
              {children && (
                <SidebarMenuSub>
                  {children.map((c) => (
                    <SidebarMenuSubItem key={c.href}>
                      <SidebarMenuSubButton isActive={isActive(pathname, c.href) && !children.some((o) => o.href.startsWith(`${c.href}/`) && isActive(pathname, o.href))} render={<Link href={c.href} onClick={close} />}>
                        {c.title}
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  ))}
                </SidebarMenuSub>
              )}
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter className="p-2">
        <ModelStatus />
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-sidebar-ring">
            <span className="grid size-9 place-items-center rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">AS</span>
            <span className="flex-1 text-sm leading-tight">
              <span className="block font-medium">AI Studio</span>
              <span className="block text-xs text-sidebar-foreground/70">Self-Hosted Workspace</span>
            </span>
            <ChevronsUpDown className="size-4 text-sidebar-foreground/70" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuItem onClick={() => void signOut()}><LogOut /> Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
