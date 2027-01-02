import type { ReactNode } from "react";
import { Tile, WorkspaceTile } from "@/components/accents";
import { nav } from "@/lib/nav";

/** The sidebar's icon and colour for a place, so a screen and its menu entry match. */
export function NavTile({ at }: { at: string }) {
  const brand = nav.flatMap((n) => n.children ?? []).find((c) => c.href === at)?.brand;
  if (brand) return <WorkspaceTile kind={brand} />;
  const { icon: Icon, hue } = nav.find((n) => n.href === at) ?? nav[0];
  return <Tile hue={hue}><Icon aria-hidden className="size-5" /></Tile>;
}

/** The top of a screen. `at` is the sidebar place it belongs to. */
export const PageHeader = ({ at, title, hint, back, children }: { at: string; title: ReactNode; hint?: ReactNode; /** A link to the screen above */ back?: ReactNode; /** The screen's action */ children?: ReactNode }) => (
  <header className="flex flex-col gap-2">
    {back}
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
        <NavTile at={at} />
        <div className="min-w-0">
          <h1 className="text-title">{title}</h1>
          {hint && <p className="text-muted-foreground">{hint}</p>}
        </div>
      </div>
      {children}
    </div>
  </header>
);
