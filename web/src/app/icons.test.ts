import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { buttonVariants } from "@/components/ui/button";

const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
const matches = (re: RegExp) => files.flatMap((f) => (readFileSync(join("src", f), "utf8").match(re) ?? []).map((m) => `${f}: ${m}`));

test("icons are Lucide components, never emojis, arrow characters or hand-drawn SVGs, except other companies' logos and the analytics chart", () => {
  expect(matches(/[\u2190-\u21FF\u2300-\u23FF\u25A0-\u27BF\u2B00-\u2BFF]|\p{Extended_Pictographic}|<svg/gu).filter((m) => !["brand-icon.tsx", "creator-analytics.tsx"].some((f) => m === `${join("components", f)}: <svg`))).toEqual([]);
});

test("Lucide icons are 16, 20 or 32px", () => {
  const names = new Set(files.flatMap((f) => [...readFileSync(join("src", f), "utf8").matchAll(/import \{([^}]+)\} from "lucide-react"/g)].flatMap((m) => m[1].split(",").map((n) => n.trim().replace(/^type /, "")))));
  const sized = matches(new RegExp(`<(?:${[...names].join("|")}|Icon|Current)\\b[^>]*size-[\\d.]+`, "g"));
  expect(sized.length).toBeGreaterThan(20);
  expect(sized.filter((m) => !/size-(4|5|8)$/.test(m))).toEqual([]);
});

test.each(["default", "sm", "lg", "icon"] as const)("the %s button is at least 44px tall", (size) => {
  const [, step] = buttonVariants({ size }).match(/(?<![\w:-])(?:h|size)-(\d+)(?!\S)/)!;
  expect(Number(step) * 4).toBeGreaterThanOrEqual(44);
});
