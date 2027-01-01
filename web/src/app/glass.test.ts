import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const roles = (selector: string) => {
  const start = css.indexOf(`\n${selector} {`);
  return Object.fromEntries([...css.slice(start, css.indexOf("}", start)).matchAll(/--([\w-]+): #([0-9A-F]{6})/gi)]
    .map((m) => [m[1], [0, 2, 4].map((i) => parseInt(m[2].slice(i, i + 2), 16))]));
};
const mix = (a: number[], b: number[], share: number) => a.map((v, i) => v * share + b[i] * (1 - share));
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test.each([":root", ".dark"])("%s text on glass and on a hovered primary button meets WCAG AA", (selector) => {
  const c = roles(selector);
  const opacity = Number(css.match(/color-mix\(in srgb, var\(--surface-raised\) (\d+)%, transparent\)/)![1]) / 100;
  // The worst case: a solid block of each colour right behind the glass.
  for (const behind of ["text", "accent-solid", "surface", "destructive"]) {
    const glass = mix(c["surface-raised"], c[behind], opacity);
    for (const fg of ["text", "text-muted", "destructive"]) expect(contrast(c[fg], glass), `${fg} over ${behind}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c["accent-solid"], glass), `accent icon over ${behind}`).toBeGreaterThanOrEqual(3);
  }
  expect(contrast(c["on-accent"], mix(c["accent-solid"], c.text, 0.85)), "hovered primary button").toBeGreaterThanOrEqual(4.5);
});

test("only navigation, search bars and sheets are glass, and the primary colour is never see-through", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
  const using = (re: RegExp) => files.filter((f) => re.test(readFileSync(join("src", f), "utf8"))).sort();
  expect(using(/(?<![\w-])glass(?![\w-])/)).toEqual(["components/bottom-bar.tsx", "components/top-bar.tsx", "components/ui/sheet.tsx"]);
  expect(using(/backdrop-(blur|filter)|bg-primary\//)).toEqual([]);
});
