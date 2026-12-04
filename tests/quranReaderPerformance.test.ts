/** A long surah opens without laying out and building all of its words at once; section texts load with their pages. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("reader performance", () => {
  it("skips laying out the pages off screen", () => {
    const css = read("src/quran2/quran2.css");
    const block = css.slice(css.indexOf(".q2-text {"), css.indexOf(".q2-text {") + 900);
    expect(block).toContain("content-visibility: auto");
    expect(block).toContain("contain-intrinsic-size: auto");
  });

  it("builds the first pages (and the ayah asked for) first, the rest interruptibly just after", () => {
    const reader = read("src/quran2/pages/Reader.tsx");
    expect(reader).toContain("const firstBatch = Math.max(40, (target ?? 0) + 20);");
    expect(reader).toContain("React.startTransition(() => setBuilt({ s, upTo: ayahCount }))");
    expect(reader).toContain("if (i >= upTo) return;");
  });

  it("finds where you stopped by measuring page blocks first, not every ayah", () => {
    const reader = read("src/quran2/pages/Reader.tsx");
    expect(reader).toContain('document.querySelectorAll<HTMLElement>(".q2-text")');
  });

  it("does not put the knowledge sections' texts in the bundle every launch reads", () => {
    const app = read("src/App.tsx");
    for (const mod of ["angels", "divineBooks", "islamPillars", "faithPillars", "faithBranches", "majorSins"]) {
      expect(app).not.toMatch(new RegExp(`^import .* from "@/data/${mod}";`, "m"));
      expect(app).toContain(`import("@/data/${mod}")`);
    }
  });
});
