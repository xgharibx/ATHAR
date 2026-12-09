// @vitest-environment jsdom
/**
 * «مصحف المدينة» A to Z: three page colours (light, the mushaf's night green, OLED
 * black) chosen in its top bar; one colour from edge to edge, the phone's bars too;
 * the page turned by the finger with the pages around it already drawn; an ayah
 * touched is lit with its bar (colours, bookmark, copy, tafsir); no «T» page.
 * And «المصحف المرتّل»: its bars step aside while you read.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { overrideThemeColor } from "@/hooks/useApplyTheme";
import { Q2_DEFAULT_PREFS } from "@/quran2/store";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/quran2/quran2.css");
const page = read("src/quran2/pages/MushafPage.tsx");

describe("the phone's bars take the colour of the screen shown", () => {
  it("lets the strongest ask win, the latest among equals, and gives the theme's colour back", () => {
    document.head.innerHTML = '<meta name="theme-color" content="#111111">';
    const meta = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content;
    const section = overrideThemeColor("#222222", 1);
    expect(meta()).toBe("#222222");
    const printed = overrideThemeColor("#0d1713", 2);
    expect(meta()).toBe("#0d1713");
    // A section mounting after the page (parents' effects run after their children's) does not win.
    const late = overrideThemeColor("#444444", 1);
    expect(meta()).toBe("#0d1713");
    printed();
    expect(meta()).toBe("#444444");
    late();
    expect(meta()).toBe("#222222");
    section();
    expect(meta()).toBe("#111111");
    section();
    expect(meta()).toBe("#111111");
  });

  it("is used by the Quran section and, above it, by the printed page in its paper's colour", () => {
    expect(read("src/quran2/Quran2Shell.tsx")).toContain('useThemeColorOverride(look === "afaq" ? null : look === "night" ? "#070c0b" : "#f6f0e2", 1)');
    expect(page).toContain("useThemeColorOverride(PAPER[tone].paper, 2)");
    for (const c of ['light: { paper: "#f8f3e8"', 'green: { paper: "#0d1713"', 'black: { paper: "#000000"']) expect(page).toContain(c);
  });
});

describe("three page colours", () => {
  it("keeps the green night page as it was, and adds black as a choice", () => {
    expect(Q2_DEFAULT_PREFS.nightTone).toBe("green");
    const green = css.slice(css.indexOf('.q2[data-palette="night"] {\n  --q2-madina-paper'));
    expect(green.slice(0, 200)).toContain("--q2-madina-paper: #0d1713");
    expect(green.slice(0, 200)).toContain("--q2-madina-rule: #b99a52");
    expect(css).toContain('.q2[data-palette="night"][data-tone="black"] {\n  --q2-madina-paper: #000;');
    const shell = read("src/quran2/Quran2Shell.tsx");
    expect(shell.match(/data-tone=\{tone\}/g)).toHaveLength(2);
  });

  it("are chosen in the page's top bar, each named, the one in use checked", () => {
    expect(page).toContain('role="radiogroup" aria-label="لون الصفحة"');
    expect(page).toContain('role="radio"');
    expect(page).toContain("aria-checked={tone === k}");
    for (const name of ['name: "فاتح"', 'name: "أخضر"', 'name: "أسود"']) expect(page).toContain(name);
  });

  it("no longer offers the «T» page (the text set on the lines): it is only the offline stand-in", () => {
    expect(page).not.toContain("pageStyle");
    expect(page).not.toContain("النص المتحقق");
    expect(read("src/quran2/store.ts")).not.toContain("pageStyle");
    expect(read("src/quran2/reader/MadinaPageView.tsx")).toContain('family ? "" : " is-text"');
  });
});

describe("turning the page", () => {
  it("lays the pages out as a book (the next on the left) and moves them with the finger", () => {
    expect(page).toContain("const slots: Array<number | null> = [nextUnit, right, prevUnit];");
    expect(page).toContain("onPointerMove={onPointerMove}");
    expect(page).toContain("place(-span + d.dx)");
    expect(css).toContain(".q2-mtrack {");
    expect(css).toMatch(/\.q2-mstage \{[^}]*touch-action: none;/);
  });

  it("turns past a quarter of the page or with a flick, else springs back; a drag never opens an ayah", () => {
    expect(page).toContain("const TURN_AT = 0.22;");
    expect(page).toContain("const FLICK = 0.45;");
    expect(page).toContain("place(-span, 240)");
    expect(page).toContain("onClickCapture");
  });

  it("prepares the pages around the open one, and never covers the page with a loading screen", () => {
    expect(page).toContain("queryClient.prefetchQuery");
    expect(page).toContain("for (const k of [1, -1, 2, 3, -2])");
    expect(page).not.toContain("تُرتَّب الصفحة كما في المصحف المطبوع");
  });
});

describe("an ayah touched", () => {
  it("is lit on the page and opens its one sheet at once (no second menu in front of it)", () => {
    // The sheet the reader uses: listen, «وقفتُ هنا», memorise, copy, share, bookmark, colours, note, tafsir.
    expect(page).toContain('<Q2Sheet open={Boolean(picked)} onClose={() => setPicked(null)} label="الآية">');
    expect(page).toContain("setPicked({ s, a });");
    expect(page).not.toContain("q2-mayah");
    expect(page).not.toContain("sheetOpen");
    expect(css).not.toContain("q2-mayah");
    expect(css).toContain('.q2-glyph.is-sel:not([class*="q2-hl-"]) { background: var(--q2-madina-sel); }');
  });

  it("shows the colour chosen in the sheet on the ayah at its head at once (the sheet covers the page)", () => {
    const sheet = read("src/quran2/reader/AyahSheet.tsx");
    expect(sheet).toContain("const color = useQ2Store((st) => st.marks[markKey(s, a)]?.color);");
    expect(sheet).toContain('className={`q2-sheet-ayah${color ? ` q2-hl-${color}` : ""}`}');
    for (const c of ["green", "gold", "rose", "blue"]) expect(css).toContain(`.q2-sheet-ayah.q2-hl-${c} { background: var(--q2-hl-${c}); }`);
  });

  it("shows your colours on the printed page, as the reader does", () => {
    const view = read("src/quran2/reader/MadinaPageView.tsx");
    expect(view).toContain("color ? `q2-hl-${color}` : \"\"");
    for (const c of ["green", "gold", "rose", "blue"]) expect(css).toContain(`.q2-glyph.q2-hl-${c} { background: var(--q2-hl-${c}); }`);
  });
});

describe("the page fonts come after install, not inside the phone apps", () => {
  it("are no longer copied into the app: each app build fits its web assets instead, before it is synced", () => {
    expect(() => read("tools/scripts/fetch-madina-fonts.mjs")).toThrow();
    for (const [wf, platform] of [["ios-build.yml", "ios"], ["android-release.yml", "android"], ["android-validate.yml", "android"]] as const) {
      const y = read(`.github/workflows/${wf}`);
      expect(y, wf).not.toContain("fetch-madina-fonts");
      const fit = y.indexOf(`run: node tools/scripts/prepare-native-web.mjs ${platform}`);
      expect(fit, wf).toBeGreaterThan(y.indexOf("npm run build"));
      expect(fit, wf).toBeLessThan(y.indexOf("npx cap sync"));
    }
    const scripts = JSON.parse(read("package.json")).scripts as Record<string, string>;
    expect(scripts["fonts:madina"]).toBeUndefined();
    expect(scripts.ios).toContain("node tools/scripts/prepare-native-web.mjs ios");
    expect(scripts.android).toContain("node tools/scripts/prepare-native-web.mjs android");
  });

  it("start downloading by themselves a moment after the phone app opens", () => {
    expect(read("src/main.tsx")).toContain(`void import("@/quran2/data/madinaAutoDownload").then((m) => m.startMadinaAutoDownload())`);
    expect(Q2_DEFAULT_PREFS.autoMadinaFonts).toBe(true);
  });
});

describe("«المصحف المرتّل»: the bars step aside while reading", () => {
  it("hides them reading on and after a few still seconds, brings them back scrolling back or on a tap beside the words", () => {
    const reader = read("src/quran2/pages/Reader.tsx");
    expect(reader).toContain('className={`q2-reader${bars ? "" : " is-calm"}`}');
    expect(reader).toContain('<header className="q2-top" inert={!bars}>');
    expect(reader).toContain('<div className="q2-player" inert={!bars}>');
    expect(reader).toContain("setBars((v) => !v)");
    expect(css).toContain(".q2-reader.is-calm .q2-top { transform: translateY(calc(-100% + var(--q2-top))); }");
    expect(css).toContain(".q2-reader.is-calm .q2-player { transform: translateY(calc(100% + 2px)); }");
  });
});
