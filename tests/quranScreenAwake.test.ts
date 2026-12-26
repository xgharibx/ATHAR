import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/**
 * Settings › الشاشة promises that the screen stays on «أثناء قراءة المصحف
 * والتسبيح والتسميع». The Quran section's pages lost this when the old Mushaf
 * was removed; each must hold it again, and for as long as audio or the
 * microphone runs (nobody touches the screen then).
 */
describe("the Quran's pages keep the screen on", () => {
  it.each([
    ["src/quran2/pages/MushafPage.tsx", "audio.playing ? null"],
    ["src/quran2/pages/Reader.tsx", "player.view.playing ? null"],
    ["src/quran2/pages/TajweedSession.tsx", 'phase === "listening" ? null'],
  ])("%s", (path, whileRunning) => {
    const src = read(path);
    expect(src).toContain('import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";');
    expect(src).toMatch(/useKeepScreenAwake\(true, \{ idleMinutes: [^}]+\}\);/);
    expect(src).toContain(whileRunning);
  });

  it.each([
    ["src/hifz2/pages/Lesson.tsx", "live"],
    ["src/hifz2/pages/OwnPage.tsx", "playing"],
    ["src/hifz2/parts/Aloud.tsx", "live"],
  ])("while something is heard: %s", (path, while_) => {
    expect(read(path)).toContain(`useKeepScreenAwake(${while_}, { idleMinutes: null });`);
  });

  it("the setting still says so", () => {
    expect(read("src/components/settings/groups/AppearanceGroup.tsx")).toContain("لا تنطفئ الشاشة أثناء قراءة المصحف والتسبيح والتسميع");
  });
});
