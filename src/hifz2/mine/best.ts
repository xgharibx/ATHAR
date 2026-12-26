/**
 * «مصحفي بصوتي»: which recitation of a page stays. The one with the least help, of two alike the clearer, and then the
 * one that was there first: a page that is good is not changed for another as good. What their sheikh accepted stays
 * whatever comes, until the person chooses another themself. A page may be put together from parts, but one that was
 * said in one go is better than a patched one.
 */
import type { QuranSounds } from "../ear/quran";

/** A piece of the mushaf in one's own voice: words [from, to) of a page, whole ayahs. Its sound is kept beside it (store.ts). */
export type Take = {
  id: number;
  page: number;
  from: number;
  to: number;
  /** The sitting it comes from: its number, when it began (ms). */
  at: number;
  /** How long it is (frames of 20 ms), and its size (bytes). */
  frames: number;
  size: number;
  /** Its words as they are said in it, also twice, and the frame at which each begins. */
  word: Int32Array;
  start: Int32Array;
  /** What each of its ayahs lacks to be as one says it alone (cut.ts); and how far the voice stands above the room (dB). */
  dear: number[];
  clear: number;
  /** How often they were helped in it. */
  helps: number;
  /** Words that were not heard well: whoever listens may hear for themself. */
  vague: number[];
  /** Its voice in some strokes, 0 to 255. */
  shape: Uint8Array;
  /** The person chose it. */
  chosen?: true;
  /** Their sheikh accepted it: who, and when (ms). */
  sheikh?: { name: string; at: number };
};

/** A take as it is used on its page: words [from, to) of it, whole ayahs. */
export type Placed<T extends Pick<Take, "from" | "to"> = Take> = { take: T; from: number; to: number };

/** From one take to another inside a page: a join, in another voice of the same person. */
const TURN = 2;
/** An ayah that nobody has said yet. */
const NONE = 1000;
/** Clearer than this (dB) is clear; and what each decibel less costs. */
const CLEAR = 25;
const NOISE = 0.1;

type Judged = Pick<Take, "from" | "to" | "dear" | "clear" | "at" | "chosen" | "sheikh">;
export const stays = (t: Pick<Take, "chosen" | "sheikh">): boolean => t.chosen === true || t.sheikh !== undefined;

/** The best way to fill a page's words [from, to) with these takes, ayah by ayah. Ayahs that nobody has said are left out. */
export function arrange<T extends Judged>(q: QuranSounds, from: number, to: number, takes: T[]): Placed<T>[] {
  const first = q.ayahOf(from);
  const count = q.ayahOf(to - 1) + 1 - first;
  // The one that was there first comes first, and stays when nothing is better.
  const all = [...takes].sort((a, b) => a.at - b.at);
  // The person's own choice goes before all, the last one first; and then their sheikh's.
  let choices = 1;
  const rank = new Map(all.map((t) => [t, t.chosen ? ++choices : t.sheikh ? 1 : 0]));
  const cost = (t: T, id: number) => (q.ayahAt[id]! < t.from || q.ayahAt[id + 1]! > t.to ? Infinity : -NONE * rank.get(t)! + (t.dear[id - q.ayahOf(t.from)] ?? 0) + Math.max(0, CLEAR - t.clear) * NOISE);
  /** For each ayah and each take (the last one is «none»): the least cost so far, and the take of the ayah before. */
  const n = all.length + 1;
  let had = new Float64Array(n);
  const came: Int32Array[] = [];
  for (let i = 0; i < count; i++) {
    const now = new Float64Array(n).fill(Infinity);
    const by = new Int32Array(n).fill(-1);
    let least = 0;
    for (let k = 1; k < n; k++) if (had[k]! < had[least]!) least = k;
    for (let k = 0; k < n; k++) {
      const own = k < all.length ? cost(all[k]!, first + i) : NONE;
      if (own === Infinity) continue;
      const turn = i === 0 || k === n - 1 || least === n - 1 ? 0 : TURN;
      const stay = had[k]!;
      const change = had[least]! + turn;
      now[k] = own + (i === 0 ? 0 : Math.min(stay, change));
      by[k] = i === 0 ? -1 : stay <= change ? k : least;
    }
    came.push(by);
    had = now;
  }
  let k = 0;
  for (let j = 1; j < n; j++) if (had[j]! < had[k]!) k = j;
  const chosen: number[] = Array(count);
  for (let i = count - 1; i >= 0; i--) {
    chosen[i] = k;
    k = came[i]![k]!;
  }
  const out: Placed<T>[] = [];
  chosen.forEach((c, i) => {
    if (c >= all.length) return;
    const [a, z] = [q.ayahAt[first + i]!, q.ayahAt[first + i + 1]!];
    const last = out[out.length - 1];
    if (last?.take === all[c] && last.to === a) last.to = z;
    else out.push({ take: all[c]!, from: a, to: z });
  });
  return out;
}

/** Is every word of the page there? */
export const isWhole = (from: number, to: number, placed: Array<Pick<Placed, "from" | "to">>): boolean => {
  let at = from;
  for (const p of placed) {
    if (p.from !== at) return false;
    at = p.to;
  }
  return at === to;
};

/** How many of its ayahs are still to be said. */
export const ayahsLeft = (q: QuranSounds, from: number, to: number, placed: Array<Pick<Placed, "from" | "to">>): number =>
  q.ayahOf(to - 1) + 1 - q.ayahOf(from) - placed.reduce((n, p) => n + q.ayahOf(p.to - 1) + 1 - q.ayahOf(p.from), 0);

/**
 * The frames of a take that say words [from, to): from the last time the first of them begins without a word before it
 * coming after, to where the next one begins so.
 */
export function framesOf(t: Pick<Take, "word" | "start" | "frames" | "from" | "to">, from: number, to: number, words: number): [number, number] {
  const begins = (w: number) => {
    if (w <= t.from) return 0;
    if (w >= t.to) return t.frames;
    let k = t.word.length;
    // The basmala before a surah belongs to its first word.
    while (k > 0 && (t.word[k - 1]! >= w || t.word[k - 1]! >= words)) k--;
    return k < t.start.length ? t.start[k]! : t.frames;
  };
  return [begins(from), begins(to)];
}
