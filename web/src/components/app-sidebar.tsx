"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Layers, LogOut } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuBadge,
  SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { BrandIcon } from "@/components/brand-icon";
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
      <SidebarHeader className="flex-row items-center gap-2 p-4">
        <Layers className="size-8 shrink-0 text-sidebar-primary" />
        <div className="text-headline">AI Studio</div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu className="p-2">
          {nav.map(({ title, href, icon: Icon, daily, children }, i) => (
            <SidebarMenuItem key={href} className={!daily && nav[i - 1]?.daily ? "mt-4" : undefined}>
              <SidebarMenuButton
                size={daily ? "lg" : "default"}
                className={daily ? undefined : "text-sidebar-foreground/70"}
                isActive={isActive(pathname, href)}
                render={<Link href={href} onClick={close} />}
              >
                <Icon /> {title}
              </SidebarMenuButton>
              {href === "/approvals" && pending ? <SidebarMenuBadge className="bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground">{pending}</SidebarMenuBadge> : null}
              {children && (
                <SidebarMenuSub>
                  {children.map((c) => (
                    <SidebarMenuSubItem key={c.href}>
                      <SidebarMenuSubButton isActive={isActive(pathname, c.href)} render={<Link href={c.href} onClick={close} />}>
                        <BrandIcon id={c.brand} className="size-4" /> {c.title}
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
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton className="text-sidebar-foreground/70" onClick={() => void signOut()}><LogOut /> Sign out</SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
