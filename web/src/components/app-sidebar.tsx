"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Layers } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuBadge,
  SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { isActive, nav } from "@/lib/nav";

export function AppSidebar() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const close = () => setOpenMobile(false);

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
          {nav.map(({ title, href, icon: Icon, badge, children }) => (
            <SidebarMenuItem key={href}>
              <SidebarMenuButton
                size="lg"
                isActive={isActive(pathname, href)}
                render={<Link href={href} onClick={close} />}
              >
                <Icon /> {title}
              </SidebarMenuButton>
              {badge ? <SidebarMenuBadge className="bg-accent text-accent-foreground">{badge}</SidebarMenuBadge> : null}
              {children && (
                <SidebarMenuSub>
                  {children.map((c) => (
                    <SidebarMenuSubItem key={c.href}>
                      <SidebarMenuSubButton isActive={isActive(pathname, c.href)} render={<Link href={c.href} onClick={close} />}>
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
      <SidebarFooter className="p-4">
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">AS</div>
          <div className="text-sm leading-tight">
            <div className="font-medium">AI Studio</div>
            <div className="text-xs text-sidebar-foreground/70">Self-Hosted Workspace</div>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
