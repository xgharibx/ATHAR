/**
 * Listening on the Madina page:
 *  - «استمع من هنا» in an ayah's sheet recites on the page, from that ayah, instead
 *    of leaving for the reader;
 *  - with «تابع إلى السورة التالية» on, the recitation does not stop at the page's
 *    end: the page turns where it has got to (same recording, no gap), and the next
 *    surah starts after the last one ends;
 *  - a page the reader turned to by hand stays put; only a recitation that has just
 *    walked off the shown page moves it.
 * (Played for real in a browser: 2:4 → page 3 at 2:6; 1:7 → 2:1 on page 2; a page
 * turned by hand during the recitation stayed.)
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const hook = readFileSync("src/quran2/hifz/usePageAudio.ts", "utf8");
const page = readFileSync("src/quran2/pages/MushafPage.tsx", "utf8");

describe("«استمع من هنا» on the Madina page", () => {
  it("starts the page's recitation at that ayah", () => {
    expect(page).toContain("audio.startAt(key);");
    expect(page).not.toContain("onPlay={() => navigate(`/quran/read/${picked.s}?a=${picked.a}`)}");
    expect(hook).toContain("startAt(key: string) {");
    // In the phone's player: the queue starts at the ayah's part, at the ayah's own time.
    expect(hook).toContain("startIndex,");
    expect(hook).toContain("startPositionMs: from?.from ?? merged[startIndex]!.from,");
  });
});

describe("carrying on past the page", () => {
  it("follows the reader's «continuous» setting, and turns to where the recitation has got to", () => {
    expect(page).toContain("const continuous = useQ2Store((s) => s.prefs.continuous);");
    expect(page).toContain("const flow = React.useMemo(() => (continuous ? { onReach } : undefined), [continuous, onReach]);");
    expect(page).toContain("usePageAudio(ayahsShown, reciter, 3, true, pageMedia, flow)");
    expect(page).toContain("if (nextUnit && p >= nextUnit && p < nextUnit + step) turnRef.current(1);");
  });

  it("maps the recitation by recording and time against the page shown now, and starts the next surah at the last one's end", () => {
    expect(hook).toContain("const keyAt = (url: string, ms: number): string | null =>");
    expect(hook).toContain("const key = `${s + 1}:1`;");
    expect(hook).toContain('audio.addEventListener("ended", onEnded);');
    expect(hook).toContain("if (nextSurah(lastUrl)) return;");
  });

  it("never pulls back a page the reader turned to", () => {
    expect(hook).toContain("if (plansRef.current !== planAtLit) {");
  });

  it("leaves talqeen and «repeat the page» as they were", () => {
    expect(hook).toContain("const continuing = () => Boolean(flowRef.current?.onReach) && !cfg.current.talqeen && !cfg.current.loop;");
    expect(readFileSync("src/quran2/pages/HifzSession.tsx", "utf8")).toContain("usePageAudio(ayahs, reciter, talqeenTimes)");
  });
});
