import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const css = fs.readFileSync("src/styles/globals.css", "utf8");

describe("success, caution and error follow the theme", () => {
  it("has a caution colour, and every light theme takes deeper success, caution and error", () => {
    expect(css).toMatch(/--warn: #f5b942;/);
    const light = /:is\(\.light, \.andalus, \.bustan, \.diwan, \.jura, \.sakina, \.teen, \.waraq\) \{[^}]*\}/.exec(css)?.[0] ?? "";
    for (const token of ["--ok:", "--danger:", "--warn:", "--on-ok:", "--on-warn:"]) expect(light).toContain(token);
  });

  it("the Light theme has a gold that reads on a pale page (not the dark themes' pale gold)", () => {
    const light = /\n  \.light \{\n    --bg: #f7f8ff;[\s\S]*?\n  \}/.exec(css)?.[0] ?? "";
    expect(light).toContain("--accent: #9a6a12;");
  });

  it("screens use the theme's colours, not fixed greens, ambers, reds and greys", () => {
    const fixed = /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|shadow)-(?:emerald|green|amber|yellow|orange|red|rose|gray|slate|zinc|neutral|stone)-\d{2,3}(?![\w-])/;
    const found: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) {
          // The miracles section keeps its own always-dark palette and illustrations.
          if (!p.endsWith(path.join("src", "ijaz"))) walk(p);
        } else if (e.name.endsWith(".tsx") && !/CompanionModal|FloatingAthar/.test(e.name) && fixed.test(fs.readFileSync(p, "utf8"))) found.push(p);
      }
    };
    walk(path.join(process.cwd(), "src"));
    expect(found).toEqual([]);
  });

  it("no words in the same colour as what they stand on (red on red: the offline banner, 1.2.140 to 1.2.152)", () => {
    const found: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".tsx")) {
          for (const [classes] of fs.readFileSync(p, "utf8").matchAll(/"[^"\n]*"|`[^`]*`/g)) {
            // A faint tint of the colour under words in it can be read; from half of it up, they sink into it.
            for (const [, colour, share] of classes.matchAll(/(?<![\w:-])bg-\(--([a-z]+)\)(?:\/(\d+))?(?![\w/])/g)) {
              if (Number(share ?? 100) >= 50 && new RegExp(`(?<![\\w:-])text-\\(--${colour}\\)(?![\\w/])`).test(classes)) found.push(`${e.name}: ${colour}`);
            }
          }
        }
      }
    };
    walk(path.join(process.cwd(), "src"));
    expect(found).toEqual([]);
  });
});
