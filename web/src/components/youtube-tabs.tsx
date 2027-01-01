import Link from "next/link";
import { cn } from "@/lib/utils";

const tabs = [{ title: "Overview", href: "/youtube" }, { title: "Analytics", href: "/youtube/analytics" }, { title: "Competitors", href: "/youtube/competitors" }] as const;

/** The parts of the YouTube workspace. Each keeps its own address, so Back and links work. */
export const YouTubeTabs = ({ current }: { current: (typeof tabs)[number]["href"] }) => (
  <nav aria-label="YouTube" className="flex gap-2 border-b">
    {tabs.map((t) => (
      <Link key={t.href} href={t.href} aria-current={t.href === current ? "page" : undefined}
        className={cn("-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-body font-semibold focus-visible:outline-2 focus-visible:outline-ring",
          t.href === current ? "border-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
        {t.title}
      </Link>
    ))}
  </nav>
);
