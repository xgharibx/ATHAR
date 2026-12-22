// @vitest-environment jsdom
/**
 * 1.2.127: the mushaf's ways in and out, the page chooser, and «أفق»'s night
 * and day from its top bar (with no day sky drawn first at night).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePageNumber } from "@/quran2/data/pageNumber";

const read = (f: string) => readFileSync(f, "utf8");

describe("the Madina mushaf: in and out", () => {
  it("goes back to the list of surahs, which opens a chosen surah or juz on its page", () => {
    const page = read("src/quran2/pages/MushafPage.tsx");
    expect(page).toContain('navigate("/quran/index?open=page", { replace: true })');
    expect(page).toContain('aria-label="رجوع إلى السور"');
    const index = read("src/quran2/pages/IndexPage.tsx");
    expect(index).toContain('params.get("open") === "page"');
    expect(index).toContain("navigate(`/quran/page/${p1}`, { state: { from: \"index\" } })");
    expect(index).toContain("navigate(`/quran/page/${pageOf(m, s, a)}`, { state: { from: \"index\" } })");
  });

  it("continues where you stopped in «مصحف المدينة»", () => {
    const hub = read("src/quran2/pages/Hub.tsx");
    expect(hub).toContain("navigate(meta.data ? `/quran/page/${pageOf(meta.data, lastRead.s, lastRead.a)}` : \"/quran/page\")");
    expect(hub).not.toContain("navigate(`/quran/read/${lastRead.s}?a=${lastRead.a}`)");
  });

  it("opens a page chooser from the page number", () => {
    const page = read("src/quran2/pages/MushafPage.tsx");
    expect(page).toContain("onClick={() => setPickPage(true)}");
    expect(page).toContain("<PagePicker");
  });

  it("reads a page number in Arabic or Western digits, 1 to 604 only", () => {
    expect(parsePageNumber("٥٣٢")).toBe(532);
    expect(parsePageNumber("532")).toBe(532);
    expect(parsePageNumber(" ۶۰۴ ")).toBe(604);
    expect(parsePageNumber("1")).toBe(1);
    for (const bad of ["0", "605", "", "abc", "12a", "1000"]) expect(parsePageNumber(bad)).toBeNull();
  });
});

describe("«أفق»: night and day", () => {
  it("has a sun and moon switch in its top bar that sets the palette", () => {
    const shell = read("src/components/ufuq/UfuqShell.tsx");
    expect(shell).toContain("<DayNightToggle />");
    expect(shell).toContain('setPrefs({ ufuqPalette: night ? "day" : "night" })');
  });

  it("starts the garden in the palette it is about to get, and puts the design on <html> before paint", () => {
    // Shared by the page's garden and the planting window (useGardenScene).
    expect(read("src/components/ufuq/garden/LiveGardenBackdrop.tsx")).toContain("useGardenScene()");
    expect(read("src/components/ufuq/garden/useGardenScene.ts")).toContain("ufuqPaletteNow(useNoorStore.getState().prefs.ufuqPalette)");
    const theme = read("src/hooks/useApplyTheme.ts");
    expect(theme).toMatch(/useLayoutEffect\(\(\) => \{\n\s+if \(useNoorStore\.persist\.hasHydrated\(\)/);
    expect(theme).toMatch(/useLayoutEffect\(\(\) => \{\n\s+if \(designMode === "ufuq"\) return;\n\s+clearUfuqDesign\(\);/);
  });
});
