/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nearestHour } from "@/components/ufuq/garden/gardenHours";
import { cardsOf } from "@/components/ufuq/cards";
import { UFUQ_TABS } from "@/components/ufuq/ufuqNav";
import { clearFill, clearInk } from "@/lib/ink";

const css = readFileSync("src/styles/ufuq.css", "utf8");
const start = css.indexOf("Clear cards ─");
const clear = css.slice(start);
/** Each page carries its own look (KeptScreens.tsx), and keeps it while it leaves. */
const PAGE = 'main :where(.screen)[data-cards]';

describe("clear cards", () => {
  it("are on every page but the Quran's and the short videos", () => {
    for (const path of ["/", "/explore", "/sebha", "/prayer-times", "/insights", "/settings/appearance", "/listen", "/library", "/quran-vocab"]) expect(cardsOf(path), path).toBe("clear");
    for (const path of ["/quran", "/quran/page/3", "/quran/hifz", "/tasmee", "/shorts", "/ijaz/miracles"]) expect(cardsOf(path), path).toBeNull();
    expect(UFUQ_TABS.filter((tab) => !cardsOf(tab.path)).map((tab) => tab.id)).toEqual(["quran"]);
  });

  it("are deeper where people stop to read", () => {
    for (const path of ["/c/morning", "/duas", "/hadith/bukhari/1", "/stories", "/seerah", "/library/hisn/3"]) expect(cardsOf(path), path).toBe("reading");
    const shade = (rule: string) => Number(new RegExp(rule + ' main :where\\(\\.screen\\)\\[data-cards="reading"\\] \\{\\s+--u-surface: rgba\\([^)]*, ([\\d.]+)\\)').exec(clear)?.[1]);
    expect(shade('palette="night"\\]\\[data-ufuq-hour\\]')).toBeGreaterThan(0.75);
    expect(shade('look="garden"\\]')).toBeGreaterThan(0.85);
  });

  it("have no blur and no pattern behind them", () => {
    expect(start).toBeGreaterThan(0);
    expect(clear).not.toMatch(/blur\(|url\(|repeating-/);
    expect(clear).toContain("backdrop-filter: none;");
  });

  // The owner, 2026-12-24: the bar of the five prayers had a square round the next one only, and «صدقة جارية» nothing at all.
  it("put nothing behind the prayers, the date and the foot of a page: no box, no patch, and no word has a glow", () => {
    expect(css).not.toContain("--u-halo");
    // No glow and no shadow anywhere. Where a tree sways behind a word it has a line of the sky's colour, and a line has no blur (gardenInk.test.tsx).
    expect([...css.matchAll(/([^{}]*)\{[^}]*text-shadow/g)].map(([, on]) => on!.trim())).toEqual([`:root[data-ufuq-look="garden"] ${PAGE} [data-ink-now="edged"]`]);
    const words = /\.u-sky-track|\.u-foot|\.u-home-date/;
    const rules = [...css.matchAll(/^([^\n{}@/][^{}]*)\{([^}]*)\}/gm)].filter(([, who]) => words.test(who!) && !/ i $/.test(who!));
    expect(rules.length).toBeGreaterThan(2);
    for (const [, who, what] of rules) expect(what, who).not.toMatch(/background|box-shadow|border(-color)?:|backdrop/);
    // The next prayer keeps its square.
    expect(clear).toMatch(/\.u-sky-slot\.is-next\) \{\s+background: var\(--u-label\)/);
  });

  // The owner, 2026-12-25, of a picture of these headings: «back to how it was».
  it("give a heading that stands on the garden a small card of its own", () => {
    const rule = (who: RegExp) => [...clear.matchAll(/^([^\n{}@/][^{}]*)\{([^}]*)\}/gm)].find(([, name]) => who.test(name!))?.[2] ?? "";
    for (const who of [/\[data-on-garden=""\], \.ls-section-head, \.settings-section-title, \.settings-section-footer/, /\.u-section-head > :is\(h2, a, button, span\)/]) {
      expect(rule(who)).toContain("background: var(--u-label);");
      expect(rule(who)).toContain("border: 1px solid var(--u-edge);");
    }
  });

  it("belong to the page only: sheets, menus and the bars keep their paper", () => {
    // Every colour of theirs is given to a page in <main>, and sheets open outside it.
    const rules = [...clear.matchAll(/^[^\n{}@/]*\{\n\s+--u-surface:/gm)];
    expect(rules.length).toBeGreaterThan(5);
    for (const [rule] of rules) expect(rule).toMatch(/ main :where\(\.screen\)\[data-cards(="reading")?\] \{/);
    expect(clear).not.toMatch(/u-tabbar|u-topbar/);
  });

  it("deepen a little when the sky is bright at night, and turn to paper for who asks for less transparency", () => {
    const shade = (hour: string) => Number(new RegExp(`${hour} main :where\\(\\.screen\\)\\[data-cards\\] \\{\\s+--u-surface: rgba\\([^)]*, ([\\d.]+)\\)`).exec(clear)?.[1]);
    const night = shade('palette="night"\\]');
    for (const hour of ["maghrib", "fajr"]) expect(shade(`hour="${hour}"\\]`)).toBeGreaterThan(night);
    // Clear, yet solid enough for daily reading, as the owner asked.
    expect(night).toBeGreaterThan(0.6);
    expect(night).toBeLessThan(0.8);
    const day = Number(/main :where\(\.screen\)\[data-cards\] \{\s+--u-surface: rgba\(255, 255, 255, ([\d.]+)\)/.exec(clear)?.[1]);
    expect(day).toBeGreaterThan(0.78);
    expect(day).toBeLessThan(0.9);
    expect(clear).toContain("prefers-reduced-transparency: reduce");
  });

  it("follow the nearer of two hours", () => {
    expect(nearestHour({ from: "maghrib", to: "night", t: 0.25 })).toBe("maghrib");
    expect(nearestHour({ from: "maghrib", to: "night", t: 0.75 })).toBe("night");
    expect(nearestHour({ from: "day", to: "day", t: 0 })).toBe("day");
  });
});

describe("the search panel in «أفق»", () => {
  it("is moved to the middle once, not twice", () => {
    const rule = css.slice(css.indexOf(".palette-panel[data-state]"), css.indexOf("Clear cards ─"));
    expect(rule).toContain("animation-name: u-palette-in;");
    expect(rule).not.toContain("translateX");
  });
});

describe("a section's own colours on clear cards", () => {
  it("are mixed with the ink there, and are exactly themselves everywhere else", () => {
    // Without a rule of its own a design falls back to 100 % of the colour.
    expect(clearInk("#f59e0b")).toBe("color-mix(in srgb, #f59e0b var(--clear-ink, 100%), var(--fg))");
    expect(clearFill("#059669")).toBe("color-mix(in srgb, #059669 var(--clear-fill, 100%), #0b1424)");
    for (const file of ["globals.css", "livingSky.css", "listen.css"]) expect(readFileSync(`src/styles/${file}`, "utf8")).not.toMatch(/--clear-(ink|fill)/);
    // On clear cards both are given, by day and at night.
    expect(clear.match(/--clear-ink: \d+%/g)!.length).toBeGreaterThanOrEqual(2);
    expect(clear).toMatch(/--clear-fill: \d+%/);
  });

  it("never leave dark words on a dark picture", () => {
    const rule = clear.slice(clear.indexOf(`${PAGE} [data-dark-picture] {`));
    expect(rule.slice(0, rule.indexOf("}"))).toMatch(/--fg: #eaeef7;/);
    const video = readFileSync("src/pages/VideoLibrary.tsx", "utf8");
    // Every panel painted nearly black carries the mark.
    for (const at of [...video.matchAll(/#08090f/g)].map((m) => m.index!)) expect(video.slice(Math.max(0, at - 420), at)).toContain("data-dark-picture");
  });
});
