"use client";

import { usePathname } from "next/navigation";
import { SidebarProvider } from "@/components/ui/sidebar";
import { isSlim } from "@/lib/nav";

/** Holds the sidebar's state. Screens that need the width get it as a slim bar of icons; the rest keep it open. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const slim = isSlim(usePathname());
  return (
    <SidebarProvider open={slim ? false : undefined} style={{ "--sidebar-width-icon": "calc(3.75rem + 1px)" } as React.CSSProperties}>
      {children}
    </SidebarProvider>
  );
}
