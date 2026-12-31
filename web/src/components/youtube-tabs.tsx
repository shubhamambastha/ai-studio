import Link from "next/link";
import { cn } from "@/lib/utils";

const tabs = [{ title: "Overview", href: "/youtube" }, { title: "Competitors", href: "/youtube/competitors" }];

/** The two halves of the YouTube workspace. Each keeps its own address, so Back and links work. */
export const YouTubeTabs = ({ current }: { current: "/youtube" | "/youtube/competitors" }) => (
  <nav aria-label="YouTube" className="flex gap-1 border-b">
    {tabs.map((t) => (
      <Link key={t.href} href={t.href} aria-current={t.href === current ? "page" : undefined}
        className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring",
          t.href === current ? "border-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
        {t.title}
      </Link>
    ))}
  </nav>
);
