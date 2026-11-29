// @vitest-environment jsdom
/**
 * The Quran audio starts where it is asked to (a word, an ayah, a resume, a
 * seek), and the Mushaf page recites through ayah boundaries without stopping.
 */
import * as React from "react";
import { act } from "react";
import { readFileSync, readdirSync } from "node:fs";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

describe("Android reads the start and seek times sent from the page", () => {
  it("never uses Capacitor's getLong, which ignored every time that fits an Integer", () => {
    const dir = "android/app/src/main/java/com/athar/adhkar";
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".java"))) {
      expect(readFileSync(`${dir}/${file}`, "utf8"), file).not.toMatch(/\bcall\.getLong\(/);
    }
    const audio = readFileSync(`${dir}/QuranAudioPlugin.java`, "utf8");
    expect(audio).toContain('PluginArgs.getLong(call, "startPositionMs", 0L)');
    expect(audio).toContain('PluginArgs.getLong(call, "positionMs", 0L)');
    expect(readFileSync(`${dir}/PluginArgs.java`, "utf8")).toContain("value instanceof Number");
  });

  it("iPhone lands exactly on the word, not on the nearest convenient frame", () => {
    const ios = readFileSync("ios/App/App/QuranAudioPlugin.swift", "utf8");
    expect(ios.match(/toleranceBefore: \.zero, toleranceAfter: \.zero/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

vi.mock("@tanstack/react-query", () => ({
  useQueries: () => [{ data: TIMING, isError: false }],
}));

const TIMING = {
  audioUrl: "https://example.test/2.mp3",
  durationMs: 100_000,
  verses: [
    { a: 2, from: 10_000, to: 14_000, words: [] },
    { a: 3, from: 14_000, to: 19_000, words: [] },
    { a: 4, from: 19_000, to: 25_000, words: [] },
  ],
};

class FakeAudio {
  static last: FakeAudio;
  src = "";
  currentTime = 0;
  paused = true;
  seeks: number[] = [];
  pauses = 0;
  listeners: Record<string, Array<() => void>> = {};
  constructor() {
    FakeAudio.last = this;
    return new Proxy(this, {
      set(target, key, value) {
        if (key === "currentTime") target.seeks.push(value as number);
        (target as unknown as Record<string | symbol, unknown>)[key] = value;
        return true;
      },
    });
  }
  addEventListener(type: string, fn: () => void) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener() {}
  emit(type: string) { for (const fn of this.listeners[type] ?? []) fn(); }
  play() { this.paused = false; this.emit("play"); return Promise.resolve(); }
  pause() { this.paused = true; this.pauses += 1; }
}

describe("the Mushaf page recites straight through", () => {
  it("does not stop and jump back at each ayah, only moves the lit ayah", async () => {
    vi.stubGlobal("Audio", FakeAudio);
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { usePageAudio } = await import("@/quran2/hifz/usePageAudio");
    const ayahs = [2, 3, 4].map((a) => ({ ayah: { s: 2, a } })) as never;
    let api: ReturnType<typeof usePageAudio> | null = null;
    function Probe() {
      api = usePageAudio(ayahs, 7, 3, true);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
    act(() => api!.toggle());
    const audio = FakeAudio.last;
    expect(audio.seeks).toEqual([10]);
    expect(api!.current).toBe("2:2");

    // (The test moves the clock on the raw object: only the hook's own seeks are recorded.)
    audio.currentTime = 14.05;
    act(() => audio.emit("timeupdate"));
    expect(audio.pauses).toBe(0);
    expect(audio.seeks).toEqual([10]);
    expect(api!.current).toBe("2:3");

    audio.currentTime = 19.1;
    act(() => audio.emit("timeupdate"));
    expect(audio.seeks).toEqual([10]);
    expect(api!.current).toBe("2:4");

    // The page ends: it stops there.
    audio.currentTime = 25.02;
    act(() => audio.emit("timeupdate"));
    expect(api!.current).toBe(null);
    expect(audio.pauses).toBeGreaterThanOrEqual(1);
    expect(audio.seeks).toEqual([10]);
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });
});
