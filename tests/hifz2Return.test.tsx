// @vitest-environment jsdom
/**
 * A page that another one lies over waits beneath it, and is found as it was left (src/lib/keptScreens.ts). A page of «الحفظ والتسميع»
 * reads what is kept on the phone again when it is come back to, and it must not be made anew for that: its place, what
 * was chosen on it, and the sound for «اسمع نفسك» would be lost.
 */
import "fake-indexeddb/auto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hold, saveSitting } from "@/hifz2/db";
import type { QuranSounds } from "@/hifz2/ear/quran";
import { keepClips } from "@/hifz2/memory";
import type { Mark, SittingRecord } from "@/hifz2/record";
import { DEFAULTS, setSettings } from "@/hifz2/settings";
import { loadSounds } from "@/hifz2/words";
import { useQ2Store } from "@/quran2/store";
import { clear, setUp, Stage } from "./hifz2Stage";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("@/hifz2/ear/ear", () => ({ theEar: async () => ({ prepare: async () => undefined }) }));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => true, earInstalled: async () => true, earMegabytes: () => 23, installEar: async () => undefined }));
vi.mock("@/hifz2/voice", () => ({ allowSound: () => undefined, knocking: () => 0, sounding: () => null, playBack: () => ({ done: new Promise(() => undefined), stop: () => undefined }), ReciterVoice: class { near() {} hush() {} tap() {} async say() { return true; } } }));

let q: QuranSounds;
let stage: Stage;
const HOUR = 3_600_000;
const word = (s: number, a: number, w: number) => q.first(s, a) + w - 1;
const slip = (here: number, there: number): Mark => ({ kind: "alert", words: [here], reason: 3, sound: 0, heard: 0, there, fork: true, at: 0, ending: "mended" });
const sitting = (at: number, w: number, marks: Mark[]): SittingRecord => ({ at, ms: 60_000, way: "front", level: "sheikh", stretches: [[q.ayahAt[q.ayahOf(w)]!, q.ayahAt[q.ayahOf(w) + 1]!]], words: 20, marks, caught: [] });
let last = 0;

beforeAll(async () => {
  setUp();
  q = await loadSounds();
}, 30_000);
beforeEach(async () => {
  setSettings({ ...DEFAULTS, noticed: true, plan: { minutes: 20, cycle: null, fresh: "none", order: "back" } });
  useQ2Store.setState({ hifz: {}, tasmeeLog: [] });
  await clear(q);
  await hold(Array.from({ length: 6236 - q.surahAt[66]! }, (_, i) => q.surahAt[66]! + i), "told", Date.now() - 60 * 24 * HOUR);
  last = Date.now() - HOUR;
  await saveSitting(q, sitting(last - 30 * HOUR, word(82, 14, 1), [slip(word(82, 14, 1), word(83, 23, 1))]));
  await saveSitting(q, sitting(last, word(2, 58, 6), [slip(word(2, 58, 6), word(7, 161, 7))]));
  stage = new Stage();
});
afterEach(() => stage.close());

/** The parts of the page that is there now. */
const parts = () => [...document.querySelectorAll(".hz-scroll > *, .hz-hero, .hz-past")];

describe("a page beneath another", () => {
  it.each([
    ["the first page", "", ".hz-past"],
    ["the light", "/light", ".hz-card"],
    ["the map of forks", "/forks", ".hz-fork-row"],
    ["a fork", "/fork?x=2.58.6-7.161.7", ".hz-road"],
    ["a record", "/record/LAST", ".hz-marks"],
    ["what is held", "/held", ".hz-juz"],
    ["the plan", "/plan", ".hz-set"],
    ["what to pray with", "/pray", ".hz-card"],
    ["Ramadan's recitation", "/arda", ".hz-card"],
  ])("%s is the same page still when it is come back to", async (_name, path, ready) => {
    await stage.open(`/quran/hifz${path.replace("LAST", String(last))}`);
    await stage.until(() => document.querySelector(ready));
    await stage.wait(150);
    const before = parts();
    expect(before.length).toBeGreaterThan(0);
    await stage.cover(true);
    expect(getComputedStyle(document.querySelector("main")!).display).toBe("none");
    await stage.cover(false);
    expect(getComputedStyle(document.querySelector("main")!).display).not.toBe("none");
    await stage.wait(150);
    expect(parts().every((x, i) => x === before[i])).toBe(true);
    expect(parts()).toHaveLength(before.length);
  });

  it("a record still has one's own voice after its fork was looked at, and what was opened on it", async () => {
    keepClips(last, new Map([[word(2, 58, 6), new Float32Array(1600)]]));
    await stage.open(`/quran/hifz/record/${last}`);
    await stage.until(() => stage.button("اسمع نفسك"));
    await stage.cover(true);
    await stage.cover(false);
    expect(stage.button("اسمع نفسك")).toBeDefined();
    // Closed and opened again, it is gone: it was in memory only.
    await stage.go("/quran/hifz");
    await stage.go(`/quran/hifz/record/${last}`);
    await stage.until(() => stage.button("انظر المفترق"));
    expect(stage.button("اسمع نفسك")).toBeUndefined();
  });

  it("the map keeps the thread that was chosen, and shows what has changed meanwhile", async () => {
    await stage.open("/quran/hifz/forks");
    await stage.until(() => document.querySelectorAll(".hz-fork-row").length === 2);
    await stage.press("المفترق التالي");
    const chosen = stage.text(".hz-map-name b");
    await stage.cover(true);
    await saveSitting(q, sitting(Date.now(), word(2, 48, 13), [slip(word(2, 48, 13), word(2, 123, 13))]));
    await stage.cover(false);
    await stage.until(() => document.querySelectorAll(".hz-fork-row").length === 3);
    expect(stage.text(".hz-map-name b")).toBe(chosen);
  });
});
