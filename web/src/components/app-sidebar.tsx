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
import { isActive, isSlim, nav } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { usePendingApprovals } from "@/lib/workspaces";

// A 44px square with the icon in the middle
const iconOnly = "justify-center group-data-[collapsible=icon]:size-11!";

export function AppSidebar() {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const slim = isSlim(pathname) && !isMobile; // icons only; a phone opens the full menu
  const close = () => setOpenMobile(false);
  const router = useRouter();
  const pending = usePendingApprovals();

  async function signOut() {
    close();
    try { await logout(); } catch { /* the session is dropped on the next request either way */ }
    router.push("/logout");
  }

  return (
    <Sidebar collapsible={slim ? "icon" : "offcanvas"}>
      <SidebarHeader className={cn("flex-row items-center gap-2 p-4", slim && "justify-center px-0")}>
        <Layers className="size-8 shrink-0 text-sidebar-primary" />
        <div className={slim ? "sr-only" : "text-headline"}>AI Studio</div>
      </SidebarHeader>
      <SidebarContent className="group-data-[collapsible=icon]:overflow-auto">
        <SidebarMenu className="p-2">
          {nav.map(({ title, href, icon: Icon, daily, children }, i) => (
            <SidebarMenuItem key={href} className={!daily && nav[i - 1]?.daily ? "mt-4" : undefined}>
              <SidebarMenuButton
                size={daily ? "lg" : "default"}
                className={cn(!daily && "text-sidebar-foreground/70", slim && iconOnly)}
                tooltip={title}
                isActive={isActive(pathname, href)}
                render={<Link href={href} onClick={close} />}
              >
                <Icon /> {slim ? <span className="sr-only">{title}</span> : title}
              </SidebarMenuButton>
              {href === "/approvals" && pending ? <SidebarMenuBadge className="bg-primary text-primary-foreground group-data-[collapsible=icon]:top-0! group-data-[collapsible=icon]:right-0 group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:min-w-4 peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground">{pending}</SidebarMenuBadge> : null}
              {/* No room for a sub-list in the slim bar, so its places become icons of their own */}
              {slim ? children?.map((c) => (
                <SidebarMenuButton key={c.href} tooltip={c.title} className={iconOnly} isActive={isActive(pathname, c.href)} render={<Link href={c.href} />}>
                  <BrandIcon id={c.brand} /> <span className="sr-only">{c.title}</span>
                </SidebarMenuButton>
              )) : children && (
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
        {!slim && <ModelStatus />}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sign out" className={cn("text-sidebar-foreground/70", slim && iconOnly)} onClick={() => void signOut()}><LogOut /> {slim ? <span className="sr-only">Sign out</span> : "Sign out"}</SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
