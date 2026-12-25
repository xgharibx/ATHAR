// @vitest-environment jsdom
/**
 * The recitation of the reader's page ends when the page is left, and goes on
 * from the word it stopped at when that is come back to: not from the first
 * ayah, and not saying that it plays when nothing does.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useQ2Player } from "@/quran2/reader/usePlayer";
import type { Q2SurahTiming } from "@/quran2/data/timings";

const played: FakeAudio[] = [];
class FakeAudio extends EventTarget {
  preload = "";
  currentTime = 0;
  playbackRate = 1;
  volume = 1;
  paused = true;
  private file: string | null = null;
  constructor() {
    super();
    played.push(this);
  }
  get src() { return this.file ?? ""; }
  set src(url: string) { this.file = url; this.currentTime = 0; }
  getAttribute() { return this.file; }
  removeAttribute() { this.file = null; }
  async play() { this.paused = false; this.dispatchEvent(new Event("play")); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event("pause")); } }
}

const timing: Q2SurahTiming = { audioUrl: "https://audio.test/2.mp3", durationMs: 90_000, verses: [{ a: 1, from: 0, to: 40_000, words: [] }, { a: 2, from: 40_000, to: 90_000, words: [] }] } as unknown as Q2SurahTiming;
let player: ReturnType<typeof useQ2Player>;
function Reader() {
  const mine = useQ2Player({ timing, title: "", artist: "", onWord: () => undefined, surah: 2, continuous: false, files: undefined, surahTitle: () => "", onSurah: () => undefined } as never);
  React.useLayoutEffect(() => { player = mine; });
  return null;
}

let root: Root;
const draw = (on: boolean) => act(async () => root.render(<React.Activity mode={on ? "visible" : "hidden"}><Reader /></React.Activity>));
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("Audio", FakeAudio);
  played.length = 0;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("goes on from where it stopped", async () => {
  await draw(true);
  await act(async () => player.toggle());
  played[0]!.currentTime = 52;
  await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
  expect(player.view).toMatchObject({ playing: true, ayah: 2 });
  await act(async () => player.setSleep(15));

  await draw(false);
  expect(played[0]!.paused).toBe(true);
  await draw(true);
  // Nothing plays, the place is still marked, and no sleep timer waits to stop it at once.
  expect(player.view).toMatchObject({ playing: false, ayah: 2, sleep: { mode: "off" } });
  await act(async () => player.toggle());
  expect(played).toHaveLength(2);
  expect(played[1]!.currentTime).toBeCloseTo(52, 0);
});
