/** The printed page at night: the tajweed font's night colours, and no daylight sheen. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { madinaFontPalette } from "@/quran2/data/madina";

describe("printed mushaf at night", () => {
  it("asks the Android/Chrome tajweed font for its night palette (light text), and only that font", () => {
    expect(madinaFontPalette("q2-madina-tajweed-dark-p3-c")).toBe("--q2-madina-tajweed-dark-p3-c");
    expect(madinaFontPalette("q2-madina-tajweed-dark-p3-c", "black")).toBe("--q2-madina-tajweed-dark-p3-c-k");
    expect(madinaFontPalette("q2-madina-tajweed-p3-c")).toBeUndefined();
    expect(madinaFontPalette("q2-madina-tajweed-dark-p3-s")).toBeUndefined();
    expect(madinaFontPalette("q2-madina-p3")).toBeUndefined();
    const loader = readFileSync("src/quran2/data/madina.ts", "utf8");
    // One night ink for the green page, one for the black.
    expect(loader).toContain("base-palette: 1; override-colors: 0 ${NIGHT_INK[tone]}");
    expect(loader).toContain('green: "#ece3cc", black: "#ebe6da"');
    expect(readFileSync("src/quran2/reader/MadinaPageView.tsx", "utf8")).toContain("fontPalette: madinaFontPalette(family, tone)");
  });

  it("draws the page flat, in one colour with the screen: no sheen, no lamp, no card shadow", () => {
    const css = readFileSync("src/quran2/quran2.css", "utf8");
    const start = css.indexOf(".q2-madina {");
    const page = css.slice(start, css.indexOf("}", start));
    expect(page).not.toContain("rgba(255, 255, 255, 0.26)");
    expect(page).not.toContain("box-shadow");
    expect(page).toContain("background: var(--q2-madina-paper)");
    expect(css).not.toContain("radial-gradient(130% 70% at 50% 0%, rgba(185, 154, 82, 0.07)");
  });
});
