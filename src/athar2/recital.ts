/**
 * What is heard of an answer: its ayahs, from a real reciter's recording, and
 * nothing else. The owner's rule of 24 December 2026: no machine reads aloud in
 * Athar. Athar's own words are written, to be read with the eye, whether the
 * question was typed or spoken. One recital at a time, for the whole page.
 */
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { loadSurahTiming } from "@/quran2/data/timings";
import { holdSound, letSound } from "./held";
import type { Turn } from "./talks";
import type { Ayah } from "./types";

/** `id`: the card it stands in. `at`: which of its ayahs. */
type One = { id: string; at: number; surah: number; ayah: number };
/** «سورة البقرة، الآيات ٢٥٥-٢٥٧»: the ayahs of a card, one by one. */
const ayahsOf = (card: Ayah): One[] => card.text.split("۝").filter((t) => t.trim()).map((_, at) => ({ id: card.id, at, surah: card.surah, ayah: card.ayah + at }));
/** The cards of an answer that hold an ayah, in their order. */
export const versesOf = (turn: Pick<Turn, "shown" | "items">): Ayah[] => [...turn.shown].sort((a, b) => a.n - b.n).flatMap((s) => { const item = s.piece.type === "verse" && s.piece.id ? turn.items[s.piece.id] : undefined; return item?.kind === "verse" ? [item] : []; });

// ---- what is being recited now, for whoever shows it

type Now = { id: string; at: number } | null;
let now: Now = null, going: AbortController | null = null;
const watching = new Set<() => void>();
const tell = (next: Now): void => { now = next; for (const w of watching) w(); };
export const useReciting = (): Now => React.useSyncExternalStore((w) => { watching.add(w); return () => watching.delete(w); }, () => now, () => null);

/** One player for every ayah. A browser lets a page sound only what a touch began, so it is woken by the touch that opens the microphone. A phone needs no such thing, and there even a silent sound would take the microphone away. */
let player: HTMLAudioElement | null = null;
const HUSH = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
export function wake(): void {
  if (Capacitor.isNativePlatform() || player || typeof Audio === "undefined") return;
  player = new Audio(HUSH); void player.play()?.catch(() => undefined);
}

const nap = (ms: number, stop: AbortSignal) => new Promise<void>((done) => { const t = setTimeout(end, ms); function end() { clearTimeout(t); stop.removeEventListener("abort", end); done(); } stop.addEventListener("abort", end); if (stop.aborted) end(); });
/** Plays one ayah, and goes on into the next one without a break. False when the recording could not be reached. */
async function play(one: One, after: One | undefined, reciter: number, stop: AbortSignal): Promise<boolean> {
  const timing = await Promise.race([loadSurahTiming(reciter, one.surah).catch(() => null), nap(7_000, stop).then(() => null)]), verse = timing?.verses.find((v) => v.a === one.ayah);
  if (stop.aborted) return true;
  if (!timing || !verse) return false;
  const audio = (player ??= new Audio()), from = verse.from - 30, to = verse.to + 80, follows = after?.surah === one.surah && after.ayah === one.ayah + 1;
  return new Promise((done) => {
    let frame = 0, begun = false;
    const off = new AbortController(), on = { signal: off.signal }, slow = setTimeout(() => { if (!begun) end(false); }, 9_000);
    function end(ok: boolean) { if (off.signal.aborted) return; clearTimeout(slow); cancelAnimationFrame(frame); off.abort(); if (!ok || !follows || stop.aborted) audio.pause(); done(ok); }
    const reached = () => audio.currentTime * 1000 >= to, follow = () => { if (reached()) return end(true); frame = requestAnimationFrame(follow); };
    const begin = () => {
      // The ayah before it is still sounding: this one is already on its way.
      if (audio.paused || Math.abs(audio.currentTime * 1000 - from) > 600) audio.currentTime = Math.max(0, from) / 1000;
      if (audio.paused) void audio.play().catch(() => end(false)); else { begun = true; frame = requestAnimationFrame(follow); }
    };
    stop.addEventListener("abort", () => end(true), on);
    audio.addEventListener("playing", () => { if (!begun) { begun = true; frame = requestAnimationFrame(follow); } }, on);
    // A page in the background draws no frames: the audio's own clock stops it then.
    audio.addEventListener("timeupdate", () => { if (begun && reached()) end(true); }, on);
    audio.addEventListener("ended", () => end(true), on); audio.addEventListener("error", () => end(false), on);
    if (audio.src === timing.audioUrl && audio.readyState >= 1) return begin();
    audio.addEventListener("loadedmetadata", begin, { once: true, ...on });
    if (audio.src !== timing.audioUrl) { audio.preload = "auto"; audio.src = timing.audioUrl; audio.load(); }
  });
}

const hidden = (): void => { if (document.hidden) hushRecital(); };
/** Recites these cards, one after another. What was playing waits for it, and goes on after. */
export async function recite(cards: Ayah[], reciter: number): Promise<"done" | "stopped" | "unheard"> {
  hushRecital();
  const mine = going = new AbortController(), list = cards.flatMap(ayahsOf);
  holdSound(); document.addEventListener("visibilitychange", hidden);
  try {
    for (const [i, one] of list.entries()) {
      tell({ id: one.id, at: one.at });
      if (!(await play(one, list[i + 1], reciter, mine.signal))) return "unheard";
      if (mine.signal.aborted) return "stopped";
    }
    return "done";
  } finally { if (going === mine) over(); }
}
function over(): void { going = null; document.removeEventListener("visibilitychange", hidden); tell(null); letSound(); }
/** Silent at once: they touched it, asked for something else, or left. */
export function hushRecital(): void { if (!going) return; going.abort(); player?.pause(); over(); }
