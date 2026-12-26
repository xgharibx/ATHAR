/**
 * «صامتًا»: on a bus, at work, or in the night beside someone asleep. You recite in
 * your mind, then touch the page: the words up to the next stop come back, and you see
 * whether they are what you said. A word that was not is touched, and the record
 * keeps it. Nothing is heard and nothing sounds.
 */
import type { Q2Text } from "@/quran2/data/text";
import { ourN } from "@/quran2/tasmee/glyphWords";
import type { QuranSounds } from "./ear/quran";
import { SELF, type Mark, type SittingRecord } from "./record";
import type { Level } from "./sheikh";
import { follows } from "./sitting";

export type SilentLook = "said" | "wrong" | "given";

export type SilentShown = {
  first: number;
  /** The last word that came back (-1: none yet), and the next one. */
  last: number;
  next: number;
  version: number;
  /** Words touched as not what was said. */
  doubts: number;
  done: boolean;
};

/** Marks where one may stop: a word that carries one ends a step. «لا» (ۙ) is not among them. */
const MAY_STOP = /[\u06D6\u06D7\u06D8\u06DA\u06DB]/;

/** Does a step end with this word: a place to stop, or the ayah's end? */
export function stops(q: QuranSounds, text: Q2Text): (word: number) => boolean {
  return (w) => {
    if (q.endsAyah(w)) return true;
    const [s, a, n] = q.ref(w);
    const mark = text.surahs[s - 1]?.ayahs[a - 1]?.words[ourN({ s, a, n }) - 1]?.after;
    return Boolean(mark && MAY_STOP.test(mark));
  };
}

type Step = { words: number[]; ms: number; hint: boolean };

export class Silent {
  shown: SilentShown;
  private readonly q: QuranSounds;
  private readonly ranges: Array<[number, number]>;
  private readonly endsStep: (word: number) => boolean;
  private readonly next: (word: number) => number;
  private readonly clock: () => number;
  private readonly steps: Step[] = [];
  private readonly doubts = new Set<number>();
  private readonly looks = new Map<number, SilentLook>();
  private readonly listeners = new Set<() => void>();
  private readonly startedAt = Date.now();
  private readonly began: number;
  private stepAt: number;

  constructor(q: QuranSounds, ranges: Array<[number, number]>, endsStep: (word: number) => boolean, clock: () => number = () => performance.now()) {
    this.q = q;
    this.ranges = ranges;
    this.endsStep = endsStep;
    this.next = follows(q, ranges);
    this.clock = clock;
    this.began = this.stepAt = clock();
    const first = ranges[0]![0];
    this.shown = { first, last: -1, next: first, version: 0, doubts: 0, done: false };
  }

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };
  get = (): SilentShown => this.shown;
  look = (word: number): SilentLook | undefined => this.looks.get(word);

  private put(patch: Partial<SilentShown>): void {
    this.shown = { ...this.shown, ...patch, version: this.shown.version + 1 };
    this.listeners.forEach((f) => f());
  }

  /** The words up to the next stop come back. */
  show(): void {
    const words: number[] = [];
    for (let w = this.shown.next; w >= 0; w = this.next(w)) {
      words.push(w);
      if (this.endsStep(w)) break;
    }
    this.came(words, false);
  }

  /** Only the next word: the thread was lost. */
  hint(): void {
    if (this.shown.next >= 0) this.came([this.shown.next], true);
  }

  private came(words: number[], hint: boolean): void {
    if (!words.length) return;
    const clock = this.clock();
    this.steps.push({ words, ms: clock - this.stepAt, hint });
    this.stepAt = clock;
    for (const w of words) this.looks.set(w, hint ? "given" : "said");
    const last = words[words.length - 1]!;
    const next = this.next(last);
    this.put({ last, next, done: next < 0 });
  }

  /** The last step goes back to blanks. */
  back(): void {
    const step = this.steps.pop();
    if (!step) return;
    for (const w of step.words) {
      this.looks.delete(w);
      this.doubts.delete(w);
    }
    this.stepAt = this.clock();
    const last = this.steps[this.steps.length - 1]?.words.at(-1) ?? -1;
    this.put({ last, next: step.words[0]!, done: false, doubts: this.doubts.size });
  }

  /** This word was not what they said; touched again, it was. */
  touch(word: number): void {
    const now = this.looks.get(word);
    if (!now || now === "given") return;
    if (this.doubts.delete(word)) this.looks.set(word, "said");
    else {
      this.doubts.add(word);
      this.looks.set(word, "wrong");
    }
    this.put({ doubts: this.doubts.size });
  }

  finish(level: Level): SittingRecord | null {
    const { q, steps } = this;
    if (!steps.length) return null;
    const marks: Mark[] = [];
    const add = (kind: Mark["kind"], word: number, reason: number, at: number) => {
      const before = marks[marks.length - 1];
      if (before?.kind === kind && before.words[before.words.length - 1] === word - 1 && q.ayahOf(before.words[0]!) === q.ayahOf(word)) before.words.push(word);
      else marks.push({ kind, words: [word], reason, sound: 0, heard: 0, at });
    };
    // Their own pace: the middle time a word took; a step that took far longer began with a pause.
    const paces = steps.filter((s) => !s.hint && s.words.length > 1).map((s) => s.ms / s.words.length).sort((a, b) => a - b);
    const pace = paces[paces.length >> 1] ?? 0;
    let at = 0;
    for (const s of steps) {
      for (const w of s.words) {
        if (s.hint) add("opened", w, 0, at);
        else if (this.doubts.has(w)) add("alert", w, SELF, at);
      }
      const extra = s.ms - pace * s.words.length;
      if (!s.hint && paces.length >= 3 && extra > 4000 && s.ms > 2.2 * pace * s.words.length) marks.push({ kind: "pause", words: [s.words[0]!], reason: 0, sound: 0, heard: 0, ms: Math.round(extra), at });
      at += s.ms;
    }
    const last = this.shown.last;
    const stretches: Array<[number, number]> = [];
    for (const [from, to] of this.ranges) {
      if (steps.some((s) => s.words.some((w) => w >= from && w < to))) stretches.push([from, last >= from && last < to ? last + 1 : to]);
    }
    return {
      at: this.startedAt,
      ms: Math.round(this.clock() - this.began),
      way: "silent",
      level,
      stretches,
      words: steps.reduce((n, s) => n + s.words.length, 0),
      marks,
      caught: [],
    };
  }
}
