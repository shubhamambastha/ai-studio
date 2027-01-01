import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = { href: string; className?: string; children: React.ReactNode };

/** Up to the parent page, above a page's title. */
export const BackLink = ({ href, className, children }: Props) => (
  <Link href={href} className={cn("tap inline-flex items-center gap-2 self-start text-body text-muted-foreground hover:underline", className)}><ArrowLeft className="size-4" /> {children}</Link>
);

/** On to the full list, beside a section's title. */
export const MoreLink = ({ href, className, children }: Props) => (
  <Link href={href} className={cn("tap inline-flex shrink-0 items-center gap-2 text-body font-semibold underline-offset-4 hover:underline", className)}>{children} <ArrowRight className="size-4" /></Link>
);
