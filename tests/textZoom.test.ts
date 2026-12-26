// @vitest-environment jsdom
/**
 * The phone's font size (Android's text zoom): capped by the app, known to the
 * page, and kept out of the few things that must fit a box exactly.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { applyTextZoom, currentTextZoom, LARGE_TEXT_ZOOM, readTextZoom } from "@/lib/textZoom";

const read = (path: string) => readFileSync(path, "utf8");

describe("the text zoom on <html>", () => {
  afterEach(() => {
    delete window.AtharText;
    document.documentElement.removeAttribute("style");
    delete document.documentElement.dataset.textZoom;
  });

  it("takes the Android app's own word for it", () => {
    window.AtharText = { zoom: () => 130, system: () => 2 };
    expect(readTextZoom()).toBeCloseTo(1.3);
    expect(applyTextZoom()).toBeCloseTo(1.3);
    expect(document.documentElement.style.getPropertyValue("--text-zoom")).toBe("1.3");
    expect(document.documentElement.dataset.textZoom).toBe("large");
    expect(currentTextZoom()).toBeCloseTo(1.3);
  });

  it("is normal at the default font size, and when it cannot be measured", () => {
    window.AtharText = { zoom: () => 100, system: () => 1 };
    expect(applyTextZoom()).toBe(1);
    expect(document.documentElement.dataset.textZoom).toBe("normal");
    delete window.AtharText;
    // jsdom draws nothing: the measurement falls back to no zoom.
    expect(readTextZoom()).toBe(1);
    expect(LARGE_TEXT_ZOOM).toBeCloseTo(1.15);
  });
});

describe("Android: the phone's font size, capped", () => {
  const activity = read("android/app/src/main/java/com/athar/adhkar/AtharActivity.java");

  it("sets the web view's text zoom from the font size, never above 130%, before the page loads", () => {
    expect(activity).toContain("static final int MAX_PERCENT = 130;");
    expect(activity).toContain("return Math.max(80, Math.min(MAX_PERCENT, Math.round(fontScale * 100f)));");
    const load = activity.slice(activity.indexOf("protected void load()"), activity.indexOf("super.load();", activity.indexOf("protected void load()")));
    expect(load).toContain("webView.getSettings().setTextZoom(zoom);");
    expect(load).toContain('webView.addJavascriptInterface(new TextZoom(zoom, fontScale), "AtharText");');
  });

  it("tells the page at start-up", () => {
    expect(read("src/main.tsx")).toContain("applyTextZoom();");
  });
});

describe("what must keep its size", () => {
  const quran = read("src/quran2/quran2.css");

  it("keeps the Madina page as printed, its lines fitted by a share of the page's own size", () => {
    expect(quran).toContain("font-size: calc(clamp(14px, 5.75cqw, 36px) / var(--text-zoom, 1));");
    expect(quran).toContain(".q2-sb-name { font-size: calc(47px / var(--text-zoom, 1));");
    const view = read("src/quran2/reader/MadinaPageView.tsx");
    expect(view).toContain("line.style.fontSize = `${(room / natural).toFixed(4)}em`;");
    // Not a px size read back from the page: it already holds the zoom.
    expect(view).not.toContain("parseFloat(getComputedStyle(line).fontSize)");
  });

  it("draws the open mushaf of the Quran's home as large as the page is, whatever the phone's font size", () => {
    const home = read("src/quran2/home/home.css");
    expect(home).toContain("font-size: calc(clamp(13px, 3.7cqw, 19px) / var(--text-zoom, 1));");
    // Its lines are the printed page's own (the rule above), each as high as the page asks for.
    expect(home).toContain("grid-auto-rows: 10.6cqw;");
  });

  it("keeps fixed controls' words to their room: the design switch, the tab bars", () => {
    expect(read("src/styles/designSwitch.css")).toContain("font-size: calc(12.5px / var(--text-zoom, 1));");
    expect(read("src/styles/ufuq.css")).toContain("font-size: calc(10.5px * min(var(--text-zoom, 1), 1.15) / var(--text-zoom, 1));");
    expect(read("src/styles/globals.css")).toContain("font-size: calc(11px * min(var(--text-zoom, 1), 1.15) / var(--text-zoom, 1));");
  });
});

describe("narrow screens and big text: things give way instead of breaking", () => {
  it("has a rem that follows the font size, for widths that must", () => {
    expect(read("src/styles/globals.css")).toContain("--zrem: calc(1rem * var(--text-zoom, 1));");
    expect(read("src/styles/settings.css")).toContain("flex: 1 1 calc(9 * var(--zrem, 1rem));");
  });

  it("hides «أفق»'s slogan with big text and fits its top bar on a narrow screen", () => {
    const ufuq = read("src/styles/ufuq.css");
    expect(ufuq).toMatch(/:root\[data-text-zoom="large"\] \.u-brand-slogan \{\s*display: none;/);
    expect(ufuq).toMatch(/@media \(max-width: 379px\) \{\s*\.u-topbar-row \{\s*grid-template-columns: auto minmax\(0, 1fr\) auto;/);
  });

  it("slims the classic bottom bar at 320px and below so every icon stays on screen", () => {
    expect(read("src/styles/globals.css")).toMatch(/@media \(max-width: 320px\) \{\s*\.floating-nav-row \{ gap: 4px; \}\s*\.floating-nav-balance \{ display: none; \}/);
  });

  it("moves the quick tasbeeh button aside while reading, with a string of beads (not a clock)", () => {
    const fab = read("src/components/layout/QuickTasbeehFab.tsx");
    expect(fab).toContain("const away = useHideOnScroll(!open);");
    expect(fab).toContain('className={cn("fab xl:hidden", away && "is-away")}');
    expect(fab).toContain("<IconTasbeeh size={26} active />");
    expect(fab).not.toContain('<path d="M12 6v6l4 2" />');
  });

  it("keeps a settings row with only a chevron or a switch on one line", () => {
    expect(read("src/styles/settings.css")).toMatch(/\.settings-row-head:not\(:has\(> \.settings-row-control\)\),\s*\.settings-row-head:has\(> \.settings-row-control > \[role="switch"\]\) \{\s*flex-wrap: nowrap;/);
  });

  it("lists the designs one under another on a narrow screen or with big text", () => {
    const css = read("src/styles/settings.css");
    expect(css).toMatch(/@media \(max-width: 379px\) \{\s*\.design-picker \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(css).toContain(':root[data-text-zoom="large"] .design-picker { grid-template-columns: minmax(0, 1fr); }');
  });

  it("leaves the reader's surah name room in the top bar, and the reciter's name in the player", () => {
    const css = read("src/quran2/quran2.css");
    expect(css).toMatch(/@media \(max-width: 379px\) \{\s*\.q2-top \{ gap: 2px; padding-inline: 6px; \}\s*\.q2-top > \.q2-icon-btn \{ width: 36px; \}/);
    expect(css).toMatch(/@media \(max-width: 400px\) \{\s*\.q2-player-row \{ flex-wrap: wrap; row-gap: 2px; \}/);
  });

  it("puts a page header's buttons under its title when they would squeeze it", () => {
    expect(read("src/styles/globals.css")).toMatch(/\.hero-head \{\s*flex-wrap: wrap;\s*\}\s*\.hero-head > \.flex-1 \{\s*flex: 1 1 calc\(8 \* var\(--zrem, 1rem\)\);/);
    for (const page of ["QuranVocab", "SeerahTimeline", "ProphetStories", "PrayerGuide", "AsmaAlHusna", "Duas", "WuduGuide", "KnowledgeSection"]) {
      expect(read(`src/pages/${page}.tsx`), page).toContain('className="hero-head flex items-start gap-3');
    }
  });

  it("lets rows of buttons wrap instead of cutting their words", () => {
    expect(read("src/pages/HadithReader.tsx")).toContain("grid-cols-[repeat(auto-fit,minmax(min(100%,calc(2.9*var(--zrem))),1fr))]");
    expect(read("src/components/video/YouTubeCoursePlayer.tsx")).toContain("grid-cols-[repeat(auto-fit,minmax(min(100%,calc(4.5*var(--zrem))),1fr))]");
  });

  it("fits the miracles section's six tabs and lets the search box shrink", () => {
    expect(read("src/styles/globals.css")).toMatch(/@media \(max-width: 340px\) \{\s*\.ijaz-nav-item \{ font-size: calc\(9\.5px \/ var\(--text-zoom, 1\)\); \}/);
    expect(read("src/ijaz/pages/IjazSearch.tsx")).toContain('className="flex-1 min-w-0 bg-transparent');
  });

  it("gives long names in the listening lists two lines instead of an ellipsis", () => {
    const css = read("src/styles/listen.css");
    expect(css).toMatch(/\.ls-row-title \{[^}]*-webkit-line-clamp: 2;/);
    expect(css).toContain("grid-template-columns: auto minmax(0, 1fr);");
  });

  it("shows the design switch's handle alone beside the Quran's tools under 350px", () => {
    expect(read("src/styles/ufuq.css")).toMatch(/@media \(max-width: 349px\) \{\s*\.u-topbar-row:has\(\[data-topbar-slot="tools"\] > :not\(\[style\*="display: none"\]\)\) \.ds-switch \{\s*width: 38px;/);
  });
});
