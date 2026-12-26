// @vitest-environment jsdom
/** The reciter's voice (src/hifz2/voice.ts): it says a stretch of words and stops, and never begins once it was hushed. */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QuranSounds } from "@/hifz2/ear/quran";

/** Each word of a surah takes half a second here. */
const timing = vi.hoisted(() => ({ wait: 0, fail: false }));
vi.mock("@/quran2/data/timings", () => ({
  loadSurahTiming: async (_reciter: number, surah: number) => {
    if (timing.wait) await new Promise((r) => setTimeout(r, timing.wait));
    if (timing.fail) throw new Error("offline");
    return { audioUrl: `https://audio.test/${surah}.mp3`, verses: [{ a: 1, from: 0 }] };
  },
  wordSpan: (_t: unknown, _a: number, n: number) => [n * 500, n * 500 + 500],
}));

class FakeAudio extends EventTarget {
  static last: FakeAudio;
  src = "";
  preload = "";
  currentTime = 0;
  paused = true;
  ended = false;
  plays = 0;
  private from = 0;
  constructor() {
    super();
    FakeAudio.last = this;
  }
  async play() {
    this.plays++;
    this.paused = false;
    this.from = performance.now() - this.currentTime * 1000;
    const go = () => {
      if (this.paused) return;
      this.currentTime = (performance.now() - this.from) / 1000;
      setTimeout(go, 20);
    };
    go();
  }
  pause() {
    this.paused = true;
  }
}

let q: QuranSounds;
beforeAll(() => void (q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))))));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  vi.resetModules();
  vi.stubGlobal("Audio", FakeAudio);
  Object.assign(timing, { wait: 0, fail: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const voice = async () => new (await import("@/hifz2/voice")).ReciterVoice(q, 6);

describe("the reciter's voice", () => {
  it("says these words and stops after them", async () => {
    const v = await voice();
    const w = q.first(67, 1);
    const said = v.say([w + 1, w + 2]);
    await vi.advanceTimersByTimeAsync(300);
    expect(FakeAudio.last.src).toContain("67.mp3");
    expect(FakeAudio.last.paused).toBe(false);
    await vi.advanceTimersByTimeAsync(2500);
    expect(await said).toBe(true);
    expect(FakeAudio.last.paused).toBe(true);
    // The second and third words: from 1.0 s to 2.0 s, and not a word more.
    expect(FakeAudio.last.currentTime).toBeGreaterThan(2);
    expect(FakeAudio.last.currentTime).toBeLessThan(2.3);
  });

  it("does not begin when it was hushed while it was still looking for the words", async () => {
    timing.wait = 1000;
    const v = await voice();
    const said = v.say([q.first(67, 1)]);
    await vi.advanceTimersByTimeAsync(200);
    v.hush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await said).toBe(false);
    expect(FakeAudio.last.plays).toBe(0);
  });

  it("answers at once when it is hushed in the middle", async () => {
    const v = await voice();
    const w = q.first(67, 1);
    const said = v.say([w, w + 1, w + 2]);
    await vi.advanceTimersByTimeAsync(700);
    v.hush();
    expect(FakeAudio.last.paused).toBe(true);
    await said;
  });

  it("says that it cannot, without a connection", async () => {
    timing.fail = true;
    expect(await (await voice()).say([q.first(67, 1)])).toBe(false);
  });
});
