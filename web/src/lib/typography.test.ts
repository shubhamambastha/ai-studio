import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { cn } from "./utils";

test("cn keeps a text style next to a text colour, and the last style wins", () => {
  expect(cn("text-body text-muted-foreground")).toBe("text-body text-muted-foreground");
  expect(cn("text-body", "text-caption")).toBe("text-caption");
});

// Tailwind's own sizes are removed in globals.css, so a stray one (say, from a new shadcn component) would silently do nothing.
test("only the four text styles and two weights are used", () => {
  const banned = /(?<![\w-])(text-(xs|sm|base|lg|\d?xl|\[[\d.]+(px|r?em)\])|font-(thin|extralight|light|medium|bold|extrabold|black|mono|serif|heading))(?![\w-])/g;
  const src = join(process.cwd(), "src");
  const found = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .flatMap((f) => (readFileSync(join(src, f), "utf8").match(banned) ?? []).map((c) => `${f}: ${c}`));
  expect(found).toEqual([]);
});
