// @vitest-environment jsdom
/**
 * The printed page in the app is recited by the phone's own player (screen off,
 * lock screen): it starts on the page's first ayah, lights each ayah, and stops at
 * the page's end, unless the screen was off then, when the recitation carries on.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const TIMING = {
  audioUrl: "https://example.test/2.mp3",
  durationMs: 100_000,
  verses: [
    { a: 2, from: 10_000, to: 14_000, words: [] },
    { a: 3, from: 14_000, to: 19_000, words: [] },
  ],
};
vi.mock("@tanstack/react-query", () => ({ useQueries: () => [{ data: TIMING, isError: false }] }));

const player = vi.hoisted(() => ({
  position: { index: 0, positionMs: 0 },
  start: vi.fn(),
  seek: vi.fn(async () => true),
  paused: 0,
}));
vi.mock("@/lib/nativeRecitation", () => ({
  hasNativeRecitation: () => true,
  startNativeRecitation: vi.fn(async (options: unknown) => {
    player.start(options);
    return { pause: () => { player.paused += 1; }, resume() {}, setRate() {}, paused: false, volume: 1 };
  }),
  nativePlaybackPosition: vi.fn(async () => ({ ...player.position, durationMs: 100_000, playing: true })),
  nativeSeek: player.seek,
}));

class SilentAudio {
  paused = true;
  src = "";
  currentTime = 0;
  addEventListener() {}
  removeEventListener() {}
  pause() { this.paused = true; }
  play() { return Promise.resolve(); }
}

describe("printed page recited by the phone's player", () => {
  it("starts on the page, lights the ayah, stops at its end; carries on if the screen was off", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Audio", SilentAudio);
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { usePageAudio } = await import("@/quran2/hifz/usePageAudio");
    const ayahs = [2, 3].map((a) => ({ ayah: { s: 2, a } })) as never;
    let api: ReturnType<typeof usePageAudio> | null = null;
    function Probe() {
      api = usePageAudio(ayahs, 7, 3, true, { title: "سورة البقرة، الصفحة ٢", artist: "مشاري راشد العفاسي" });
      return null;
    }
    const root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
    await act(async () => { api!.toggle(); await vi.advanceTimersByTimeAsync(0); });
    expect(player.start).toHaveBeenCalledWith(expect.objectContaining({
      startIndex: 0,
      startPositionMs: 10_000,
      verses: [expect.objectContaining({ url: TIMING.audioUrl, title: "سورة البقرة، الصفحة ٢", artist: "مشاري راشد العفاسي" })],
    }));

    player.position = { index: 0, positionMs: 15_000 };
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(api!.current).toBe("2:3");
    expect(api!.playing).toBe(true);

    // The page's end, on screen: it stops.
    player.position = { index: 0, positionMs: 19_050 };
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(api!.playing).toBe(false);
    expect(player.paused).toBe(1);

    // Again, but the screen is off when the page ends: it carries on.
    await act(async () => { api!.toggle(); await vi.advanceTimersByTimeAsync(0); });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    player.position = { index: 0, positionMs: 30_000 };
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(api!.playing).toBe(true);

    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
