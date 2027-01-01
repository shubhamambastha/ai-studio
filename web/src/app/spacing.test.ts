import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// The 8-point steps are described in globals.css. Generated components in components/ui keep their own small insets.
test("gaps, padding and margins use only the 8, 16, 24, 32 and 48px steps", () => {
  const spacing = /(?<![\w.-])-?(?:gap|gap-[xy]|space-[xy]|[pm][xytblrse]?)-(\d[\d.]*|\[[^\]]+\])(?![\w./-])/g;
  const steps = new Set(["0", "2", "4", "6", "8", "12"]);
  const allowed = (cls: string, line: string) =>
    (/^mt-(0\.5|1)$/.test(cls) && line.includes("size-4")) || // lines a checkbox or icon up with its first line of text
    (cls === "px-1" && /min-w-4|<code/.test(line)) || // inside a count bubble or inline code
    (cls === "pb-24" && line.includes("<main")); // clears the phone tab bar
  const found = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx") && !f.includes(".test.") && !f.includes(join("components", "ui")))
    .flatMap((f) => readFileSync(join("src", f), "utf8").split("\n").flatMap((line, i) =>
      [...line.matchAll(spacing)].filter((m) => !steps.has(m[1]) && !allowed(m[0], line)).map((m) => `${f}:${i + 1} ${m[0]}`)));
  expect(found).toEqual([]);
});

test("the page and the top bar share one screen margin", () => {
  expect(readFileSync("src/app/(app)/layout.tsx", "utf8")).toMatch(/<main className="[^"]*(?<![\w-])p-\(--screen-margin\)/);
  expect(readFileSync("src/components/top-bar.tsx", "utf8")).toMatch(/<header className="[^"]*px-\(--screen-margin\)/);
});
