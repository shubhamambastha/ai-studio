"use client";

import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { SidebarProvider } from "@/components/ui/sidebar";
import { isSlim } from "@/lib/nav";

const KEY = "sidebar";
const saved = () => { try { return localStorage.getItem(KEY) !== "collapsed"; } catch { return true; } };
const noSubscription = () => () => {};

/**
 * Holds the sidebar's state: open, or a slim bar of icons. The choice is remembered on this device.
 * Screens that need the width start slim, and opening the sidebar there leaves the remembered choice alone.
 */
// ponytail: the server always renders it open, so a collapsed sidebar slides shut on a full reload. Set it from a <head> script like the theme if that grates.
export function AppShell({ children }: { children: React.ReactNode }) {
  const slim = isSlim(usePathname());
  const remembered = useSyncExternalStore(noSubscription, saved, () => true);
  const [choice, setChoice] = useState<boolean>();
  const [slimOpen, setSlimOpen] = useState(false);

  function change(open: boolean) {
    if (slim) return setSlimOpen(open);
    setChoice(open);
    try { localStorage.setItem(KEY, open ? "open" : "collapsed"); } catch { /* storage blocked: applies for this visit only */ }
  }

  return (
    <SidebarProvider open={slim ? slimOpen : choice ?? remembered} onOpenChange={change} style={{ "--sidebar-width-icon": "calc(3.75rem + 1px)" } as React.CSSProperties}>
      {children}
    </SidebarProvider>
  );
}
