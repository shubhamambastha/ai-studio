import { AppSidebar } from "@/components/app-sidebar";
import { BottomBar } from "@/components/bottom-bar";
import { TopBar } from "@/components/top-bar";
import { SidebarProvider } from "@/components/ui/sidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        {/* bottom padding clears the phone tab bar */}
        <main className="flex-1 p-(--screen-margin) pb-24 md:pb-(--screen-margin)">{children}</main>
      </div>
      <BottomBar />
    </SidebarProvider>
  );
}
