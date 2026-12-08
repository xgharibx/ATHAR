import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The classic adhkar list scrolls long; a frosted card re-blurs on every
// frame and holds its own GPU layer. These guards keep the list cards and the
// star dust behind them cheap to scroll.
const css = readFileSync("src/styles/globals.css", "utf8");
const card = readFileSync("src/components/dhikr/DhikrCard.tsx", "utf8");
const list = readFileSync("src/components/dhikr/DhikrList.tsx", "utf8");
const home = readFileSync("src/pages/Home.tsx", "utf8");
const ruqyah = readFileSync("src/pages/Ruqyah.tsx", "utf8");

function rule(selector: string): string {
  const at = css.lastIndexOf(`${selector} {`);
  expect(at, `${selector} rule`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("}", at));
}

describe("long lists scroll without frost", () => {
  it("list cards carry the class that drops the frost", () => {
    expect(card).toMatch(/"dhikr-list-card glass-strong /);
  });

  it("the class removes backdrop-filter, prefixed too", () => {
    const r = rule(".no-frost");
    expect(css).toMatch(/\.dhikr-list-card,\s*\.no-frost \{/);
    expect(r).toMatch(/(^|[\s;{])backdrop-filter:\s*none/);
    expect(r).toMatch(/-webkit-backdrop-filter:\s*none/);
  });

  it("the other long runs of frosted surfaces take no-frost", () => {
    // The counter box inside every adhkar card.
    expect(card).toMatch(/"mt-4 glass no-frost /);
    // The three category chip rows on the classic home.
    expect(home.match(/rounded-2xl glass no-frost border min-w-\[60px\]/g)?.length).toBe(3);
    expect(home).not.toMatch(/rounded-2xl glass border min-w-\[60px\]/);
    // Ruqyah: every item card and every section card.
    expect(ruqyah).toMatch(/"border-\(--stroke\) glass no-frost"/);
    expect(ruqyah).toMatch(/<Card className="no-frost p-0 overflow-hidden">/);
  });

  it("the star dust behind the list is hidden", () => {
    expect(list).toMatch(/dhikr-page-stars dhikr-list-stars/);
    expect(rule(".dhikr-list-stars")).toMatch(/display:\s*none/);
  });

  it("the rules sit after the glass rules so they win", () => {
    expect(css.lastIndexOf(".no-frost {")).toBeGreaterThan(css.lastIndexOf(".glass-strong"));
  });
});
