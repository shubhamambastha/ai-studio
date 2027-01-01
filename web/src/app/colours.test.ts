import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const roles = (selector: string) => {
  const start = css.indexOf(`\n${selector} {\n  --surface:`);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9A-F]{6})/gi)].map((m) => [m[1], m[2]]));
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test.each([":root", ".dark"])("%s text and controls meet WCAG AA", (selector) => {
  const c = roles(selector);
  for (const [fg, bg, min] of [
    ["text", "surface", 4.5], ["text", "surface-raised", 4.5], ["text", "surface-subtle", 4.5],
    ["text-muted", "surface", 4.5], ["text-muted", "surface-raised", 4.5], ["text-muted", "surface-subtle", 4.5],
    ["on-accent", "accent-solid", 4.5], ["accent-solid", "surface", 4.5], ["accent-solid", "surface-raised", 4.5],
    ["accent-soft-foreground", "accent-soft", 4.5], ["text", "accent-soft", 4.5], ["text-muted", "accent-soft", 4.5],
    ["success", "success-soft", 4.5], ["destructive", "surface", 4.5], ["destructive", "surface-raised", 4.5],
    ["border-strong", "surface", 3], ["border-strong", "surface-raised", 3],
  ] as const) expect(contrast(c[fg], c[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
});

test("components use colour tokens, with no raw colours or gradients", () => {
  const raw = /#[0-9a-f]{6}\b|\brgba?\(|\bhsla?\(|\boklch\(|gradient|\b(?:bg|text|border|ring|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d/i;
  const offenders = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    .filter((f) => raw.test(readFileSync(join("src", f), "utf8")));
  expect(offenders).toEqual([]);
});
