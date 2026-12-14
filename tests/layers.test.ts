import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const files = (dir: string, ext: RegExp): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p, ext) : ext.test(e.name) ? [p] : [];
  });

describe("layers: every app-wide one has a name", () => {
  it("defines the scale in one place, low to high", () => {
    const css = fs.readFileSync("src/styles/globals.css", "utf8");
    const scale = ["--z-overlay", "--z-chrome", "--z-sheet", "--z-page-top", "--z-banner", "--z-fab", "--z-fab-over", "--z-install", "--z-nav", "--z-cover", "--z-cover-sheet", "--z-focus", "--z-menu", "--z-curtain"];
    const values = scale.map((name) => Number(new RegExp(`${name}: (\\d+);`).exec(css)?.[1]));
    expect(values.every((v) => Number.isFinite(v))).toBe(true);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
  });

  it("no stylesheet or screen writes an app-wide layer (50 and up) as a bare number", () => {
    const bare: string[] = [];
    for (const f of files("src", /\.css$/)) {
      for (const m of fs.readFileSync(f, "utf8").matchAll(/z-index:\s*(\d+)/g)) if (Number(m[1]) >= 50) bare.push(`${f}: ${m[0]}`);
    }
    for (const f of files("src", /\.tsx$/)) {
      const text = fs.readFileSync(f, "utf8");
      for (const m of text.matchAll(/\bz-\[?(\d+)\]?(?![\w-])/g)) if (Number(m[1]) >= 50) bare.push(`${f}: ${m[0]}`);
      for (const m of text.matchAll(/zIndex:\s*(\d+)/g)) if (Number(m[1]) >= 50) bare.push(`${f}: ${m[0]}`);
    }
    expect(bare).toEqual([]);
  });

  it("the old Mushaf reader's styles and animations are gone (nothing draws them)", () => {
    const css = fs.readFileSync("src/styles/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/\.mushaf-(reader|action-bar|audio-bar|note-sheet|bottom-bar|overlay)\b/);
    expect(css).not.toMatch(/@keyframes (mushaf-|surahFrameGlow|completionPop|ctxMenuIn)/);
  });
});
