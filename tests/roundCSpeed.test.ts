import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPrayerWidgetClockContext } from "@/lib/prayerWidget";

const src = (path: string) => readFileSync(path, "utf8");

describe("start-up speed (round C)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("draws the first adhkar cards at once and the rest in a transition after the first paint", () => {
    const list = src("src/components/dhikr/DhikrList.tsx");
    expect(list).toMatch(/const FIRST_CARDS = 6;/);
    expect(list).toMatch(/requestAnimationFrame\(\(\) => React\.startTransition\(\(\) => setRenderAll\(true\)\)\)/);
    expect(list).toMatch(/shownEntries\.map\(\(entry, displayIndex\)/);
    // A list that must scroll on the way in is drawn whole from the start.
    expect(list).toMatch(/props\.focusIndex != null/);
    expect(list).toMatch(/sectionResume\?\.dayKey === resumeDayKey/);
  });

  it("preloads the first screens one per idle moment, not all at once", () => {
    const app = src("src/App.tsx");
    expect(app).toMatch(/const pages: Array<\(\) => Promise<unknown>> = \[/);
    expect(app).toMatch(/schedule\(\(\) => next\(i \+ 1\)\)/);
    expect(app).not.toMatch(/void import\("@\/quran2\/pages\/Hub"\);\s*void import/);
  });

  it("waits for a quiet moment before the first tab scroll in the bottom bar", () => {
    const nav = src("src/components/layout/FloatingNav.tsx");
    expect(nav).toMatch(/navScrolledOnce/);
    expect(nav).toMatch(/requestIdleCallback\(\(\) => reveal\('auto'\)/);
  });

  it("brings the moving stars within a second and a half, and gives the GPU back when they go", () => {
    const bg = src("src/components/background/NoorBackground.tsx");
    expect(bg).toMatch(/requestIdleCallback\(settle, \{ timeout: 1500 \}\)/);
    expect(src("src/components/background/sky/skyGl.ts")).toMatch(/WEBGL_lose_context/);
  });

  it("reads the time zone once for widgets mounting together, and again when asked or when the offset moves", () => {
    const resolved = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    getPrayerWidgetClockContext(true);
    const afterFresh = resolved.mock.calls.length;
    getPrayerWidgetClockContext();
    getPrayerWidgetClockContext();
    expect(resolved.mock.calls.length).toBe(afterFresh);
    getPrayerWidgetClockContext(true);
    expect(resolved.mock.calls.length).toBe(afterFresh + 1);

    const offset = vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-180);
    const moved = getPrayerWidgetClockContext();
    expect(resolved.mock.calls.length).toBe(afterFresh + 2);
    expect(moved.utcOffsetMinutes).toBe(180);
    offset.mockRestore();
  });
});
