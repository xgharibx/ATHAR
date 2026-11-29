/** The printed page at night: the tajweed font's night colours, and no daylight sheen. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { madinaFontPalette } from "@/quran2/data/madina";

describe("printed mushaf at night", () => {
  it("asks the Android/Chrome tajweed font for its night palette (light text), and only that font", () => {
    expect(madinaFontPalette("q2-madina-tajweed-dark-p3-c")).toBe("--q2-madina-tajweed-dark-p3-c");
    expect(madinaFontPalette("q2-madina-tajweed-p3-c")).toBeUndefined();
    expect(madinaFontPalette("q2-madina-tajweed-dark-p3-s")).toBeUndefined();
    expect(madinaFontPalette("q2-madina-p3")).toBeUndefined();
    const loader = readFileSync("src/quran2/data/madina.ts", "utf8");
    expect(loader).toContain("base-palette: 1; override-colors: 0 ${NIGHT_INK}");
    expect(readFileSync("src/quran2/reader/MadinaPageView.tsx", "utf8")).toContain("fontPalette: madinaFontPalette(family)");
  });

  it("drops the paper's white sheen on the night page", () => {
    const css = readFileSync("src/quran2/quran2.css", "utf8");
    const night = css.slice(css.indexOf('.q2[data-palette="night"] .q2-madina {'));
    expect(night.slice(0, 400)).not.toContain("rgba(255, 255, 255, 0.26)");
  });
});
