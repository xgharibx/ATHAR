/**
 * No element keeps a GPU layer it only needs for a moment. Every button held
 * one for as long as it was on screen (`will-change: transform`; 58 on the
 * classic home), and the page wrapper kept the whole page, however long, in
 * one more (`will-change: opacity`), which took two thirds of the raster work
 * while scrolling the morning adhkar. A press or a page fade promotes the
 * element for as long as it runs.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
function rule(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return "";
  return css.slice(at, css.indexOf("}", at));
}

describe("tap feedback and page fades hold no permanent GPU layer", () => {
  const css = strip(read("src/styles/globals.css"));

  it("buttons", () => {
    expect(read("src/components/ui/Button.tsx")).not.toMatch(/will-change/);
  });

  it("the press effect", () => {
    expect(rule(css, ".press-effect")).toMatch(/transition/);
    expect(rule(css, ".press-effect")).not.toMatch(/will-change/);
  });

  it("the page wrapper", () => {
    expect(rule(css, ".route-page-wrapper")).not.toMatch(/will-change/);
  });
});

describe("the daily hadith card offline", () => {
  it("handles a failed fetch, and a failed shuffle stops its spinner", () => {
    const card = read("src/components/ui/DailyCarousel.tsx");
    const daily = card.slice(card.indexOf("fetchDailyHadith(dateKey)"), card.indexOf("}, [dateKey]);"));
    expect(daily).toMatch(/\.catch\(/);
    const shuffle = card.slice(card.indexOf("fetchRandomHadith(hadith?.id)"));
    const call = shuffle.slice(0, shuffle.indexOf("return;"));
    expect(call).toMatch(/\.catch\(/);
    expect(call).toMatch(/\.finally\(\(\) => setHadithLoading\(false\)\)/);
  });
});
