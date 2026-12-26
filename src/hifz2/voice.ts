/**
 * What the sheikh sounds like: a soft knock, and the reciter's own voice saying a few
 * words of his recitation (Quran.com's recordings, timed word by word). Only a
 * reciter ever reads the Quran here. His sound is kept near the place being
 * recited, so that it comes at once.
 */
import { loadSurahTiming, wordSpan, type Q2SurahTiming } from "@/quran2/data/timings";
import type { QuranSounds } from "./ear/quran";
import { timedAs } from "./words";

/** What run by the sheikh's acts must be able to do; the tests have one of their own. */
export type Speaker = {
  /** Have the sound around this word at hand. */
  near: (word: number) => void;
  /** Say these words, in order. False when it cannot: no connection, or no timing. */
  say: (words: number[]) => Promise<boolean>;
  tap: (twice: boolean) => void;
  hush: () => void;
};

/** A moment of nothing (44 samples), to let the page make sound later. */
const NOTHING = "data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==";
/** Longer than this without a sound, and the word is shown instead. */
const TOO_LATE = 2500;

let element: HTMLAudioElement | null = null;
let context: AudioContext | null = null;

function player(): HTMLAudioElement | null {
  try {
    if (!element) {
      element = new Audio();
      element.preload = "auto";
    }
    return element;
  } catch {
    // No sound on this device: the page alone.
    return null;
  }
}
function knocker(): AudioContext | null {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    return context;
  } catch {
    return null;
  }
}

/** What sounds are made with, running if the phone allows it. */
export const sounding = knocker;

/** Called from a touch: some phones let a page make sound later only if a touch began it. */
export function allowSound(): void {
  const el = player();
  if (el && !el.src) {
    el.src = NOTHING;
    void el.play().catch(() => undefined);
  }
  knocker();
}

/** One soft knock, like a knuckle on wood: over within a tenth of a second. */
function knock(ctx: AudioContext, at: number): void {
  for (const [hz, height, length] of [[392, 0.22, 0.09], [784, 0.08, 0.05]] as const) {
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.frequency.setValueAtTime(hz * 1.35, at);
    tone.frequency.exponentialRampToValueAtTime(hz, at + 0.03);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(height, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(gain).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + length + 0.02);
  }
}

/** The knock by itself. */
export function knocking(): void {
  const ctx = knocker();
  if (ctx) knock(ctx, ctx.currentTime + 0.01);
}

export class ReciterVoice implements Speaker {
  private readonly q: QuranSounds;
  private readonly reciter: number;
  private timing: Q2SurahTiming | null = null;
  private surah = 0;
  private stop: (() => void) | null = null;
  /** Goes up with every request and every hush: what was asked before is not said any more. */
  private turn = 0;
  private nearAt = -1;

  constructor(q: QuranSounds, reciter: number) {
    this.q = q;
    this.reciter = reciter;
  }

  private async load(surah: number): Promise<Q2SurahTiming | null> {
    if (surah !== this.surah || !this.timing) {
      const timing = await loadSurahTiming(this.reciter, surah).catch(() => null);
      this.timing = timing;
      this.surah = surah;
    }
    return this.timing;
  }

  near(word: number): void {
    if (word < 0 || word >= this.q.words) return;
    const [s, a] = this.q.ref(word);
    const ayah = this.q.ayahOf(word);
    if (ayah === this.nearAt || this.stop) return;
    this.nearAt = ayah;
    void this.load(s).then((t) => {
      const el = player();
      const verse = t?.verses.find((v) => v.a === a);
      if (!el || !t || !verse || this.stop) return;
      if (el.src !== t.audioUrl) el.src = t.audioUrl;
      el.currentTime = verse.from / 1000;
    });
  }

  /** `onWord`: the word he is saying. */
  async say(words: number[], onWord?: (word: number) => void): Promise<boolean> {
    this.hush();
    const turn = this.turn;
    const el = player();
    if (!el || !words.length) return false;
    const first = this.q.ref(words[0]!);
    const last = this.q.ref(words[words.length - 1]!);
    if (first[0] !== last[0]) return false;
    const t = await this.load(first[0]);
    const span = (w: [number, number, number]) => t && wordSpan(t, w[1], timedAs(this.q, w, t.verses.find((v) => v.a === w[1])?.words ?? []));
    const from = span(first);
    const to = span(last);
    if (!t || !from || !to || to[1] <= from[0] || turn !== this.turn) return false;
    /** When each begins, for whoever wants to follow. */
    const begins = onWord ? words.flatMap((w): Array<[number, number]> => [[w, span(this.q.ref(w))?.[0] ?? -1]]).filter(([, ms]) => ms >= 0) : [];
    let told = 0;
    if (el.src !== t.audioUrl) el.src = t.audioUrl;
    el.currentTime = Math.max(0, from[0] - 30) / 1000;
    return new Promise<boolean>((resolve) => {
      let frame = 0;
      let heard = false;
      const over = (ok: boolean) => {
        cancelAnimationFrame(frame);
        window.clearTimeout(late);
        window.clearInterval(slow);
        el.removeEventListener("error", failed);
        el.pause();
        this.stop = null;
        resolve(ok);
      };
      const failed = () => over(false);
      const look = () => {
        if (!el.paused && el.currentTime * 1000 > from[0]) heard = true;
        for (; heard && told < begins.length && begins[told]![1] <= el.currentTime * 1000; told++) onWord?.(begins[told]![0]);
        if (el.currentTime * 1000 >= to[1] + 60 || el.ended) over(true);
      };
      const run = () => {
        look();
        if (this.stop) frame = requestAnimationFrame(run);
      };
      // Every frame, and four times a second where frames do not come.
      const slow = window.setInterval(look, 250);
      const late = window.setTimeout(() => !heard && over(false), TOO_LATE);
      this.stop = () => over(heard);
      el.addEventListener("error", failed);
      el.play().then(() => (frame = requestAnimationFrame(run)), failed);
    });
  }

  tap(twice: boolean): void {
    const ctx = knocker();
    if (!ctx) return;
    knock(ctx, ctx.currentTime + 0.01);
    if (twice) knock(ctx, ctx.currentTime + 0.19);
  }

  hush(): void {
    this.turn++;
    this.stop?.();
  }
}

/** The reciter's own sound, given back to them («اسمع نفسك»). Resolves when it is over. */
export function playBack(pcm: Float32Array, rate = 16_000): { done: Promise<void>; stop: () => void } {
  const ctx = knocker();
  if (!ctx) return { done: Promise.resolve(), stop: () => undefined };
  const buffer = ctx.createBuffer(1, pcm.length, rate);
  let peak = 0.02;
  for (const v of pcm) peak = Math.max(peak, Math.abs(v));
  // A quiet recording is raised to be heard.
  const up = Math.min(12, 0.8 / peak);
  buffer.copyToChannel(Float32Array.from(pcm, (v) => v * up), 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  const done = new Promise<void>((resolve) => (source.onended = () => resolve()));
  source.start();
  return {
    done,
    stop: () => {
      try {
        source.stop();
      } catch {
        // Over already.
      }
    },
  };
}
