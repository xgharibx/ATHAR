/**
 * «الضعيف»: the words that slipped, and when each comes back. A sheikh asks for such a
 * place again the next day, and once more some days later; said rightly both times, it is
 * left to the cycle.
 */
import type { QuranSounds } from "../ear/quran";
import { measured, placesAgain, type Mark, type SittingRecord } from "../record";
import type { Place } from "./wird";

/** A word that slipped, by its place: «2:58:6». */
export type Spot = {
  key: string;
  kind: Mark["kind"];
  reason: number;
  /** How often it slipped, and when last (ms). */
  count: number;
  last: number;
  /** How often it was said rightly since then, and when last (ms). */
  well?: number;
  seen?: number;
  /**
   * The word of the other place it was mixed up with. That one is a spot too, for the two are kept apart by reciting
   * both; if nothing ever slipped there, its `count` is 0.
   */
  with?: string;
};

/** Days until it comes back: after the slip, and after the first time it was said rightly. */
const COMES_BACK = [1, 3];
/** So often said rightly, and it is no weak place any more. */
export const FIRM = COMES_BACK.length;

export const wordOf = (q: QuranSounds, key: string): number => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number];
  return q.first(s, a) + w - 1;
};

export const isWeak = (x: Spot): boolean => (x.well ?? 0) < FIRM;

/** In how many days it comes back, 0 being today; null for a place that is firm. */
export function backIn(x: Spot, today: number, dayOf: (ms: number) => number): number | null {
  const well = x.well ?? 0;
  return well < FIRM ? Math.max(0, COMES_BACK[well]! - today + dayOf(Math.max(x.last, x.seen ?? 0))) : null;
}
/** Is it this place's day? */
export const isDue = (x: Spot, today: number, dayOf: (ms: number) => number): boolean => backIn(x, today, dayOf) === 0;

/** Marks that say something of the memory: an alert, or a word given. */
export const slipped = (m: Mark): boolean => m.kind === "alert" || m.kind === "opened";

/**
 * The places due today, each with a little before and after it: those that slipped most
 * often first, then the latest. One ayah's words make one place, or two when they lie far apart.
 * Right after a place comes the one it was mixed up with: side by side they are told apart best.
 */
export function placesDue(q: QuranSounds, spots: Spot[], held: (ayah: number) => boolean, mayStop: (word: number) => boolean, today: number, dayOf: (ms: number) => number): Place[] {
  const by = new Map<number, Spot[]>();
  for (const x of spots) {
    if (!isDue(x, today, dayOf)) continue;
    const ayah = q.ayahOf(wordOf(q, x.key));
    if (held(ayah)) by.set(ayah, [...(by.get(ayah) ?? []), x]);
  }
  const out: Array<Place & { count: number; last: number; keys: string[]; with: string[] }> = [];
  for (const [ayah, list] of by) {
    const marks = list.map((x): Mark => ({ kind: x.kind, words: [wordOf(q, x.key)], reason: x.reason, sound: 0, heard: 0, at: 0 }));
    for (const words of placesAgain(q, marks, mayStop)) {
      const mine = list.filter((x) => wordOf(q, x.key) >= words[0] && wordOf(q, x.key) < words[1]);
      if (!mine.length) continue;
      const count = Math.max(...mine.map((x) => x.count));
      out.push({ ayah, words, likely: 1 / (1 + count), count, last: Math.max(...mine.map((x) => x.last)), keys: mine.map((x) => x.key), with: mine.flatMap((x) => x.with ?? []) });
    }
  }
  const left = new Set(out.sort((a, b) => b.count - a.count || b.last - a.last));
  const places: Place[] = [];
  for (const p of out) {
    if (!left.has(p)) continue;
    for (const x of [p, ...out.filter((o) => o !== p && (o.keys.some((k) => p.with.includes(k)) || o.with.some((k) => p.keys.includes(k))))]) {
      if (left.delete(x)) places.push({ ayah: x.ayah, words: x.words, likely: x.likely });
    }
  }
  return places;
}

/** The spots after a sitting: the ones that slipped now, and the ones that were said rightly on their day. */
export function spotsAfter(q: QuranSounds, r: Pick<SittingRecord, "stretches" | "marks" | "at" | "way" | "sheikh">, known: Map<string, Spot>, dayOf: (ms: number) => number): Spot[] {
  const out = new Map<string, Spot>();
  if (!measured(r)) return [];
  const touched = new Set(r.marks.flatMap((m) => m.words));
  for (const x of known.values()) {
    const w = wordOf(q, x.key);
    if (touched.has(w) || !isWeak(x) || !r.stretches.some(([a, b]) => w >= a && w < b)) continue;
    // Twice on one day is once.
    if (dayOf(r.at) <= dayOf(Math.max(x.last, x.seen ?? 0))) continue;
    out.set(x.key, { ...x, well: (x.well ?? 0) + 1, seen: r.at });
  }
  for (const m of r.marks.filter(slipped)) {
    for (const w of m.words) {
      const key = q.key(w);
      const other = m.fork && w === m.words[0] ? q.key(m.there!) : known.get(key)?.with;
      out.set(key, { key, kind: m.kind, reason: m.reason, count: (known.get(key)?.count ?? 0) + 1, last: r.at, ...(other ? { with: other } : {}) });
    }
  }
  // The other place of a fork comes back with it, unless it slipped in this sitting itself.
  for (const m of r.marks.filter((x) => x.fork && slipped(x))) {
    const key = q.key(m.there!);
    const mine = q.key(m.words[0]!);
    const had = out.get(key) ?? known.get(key);
    if (had?.last === r.at) continue;
    out.set(key, had ? { ...had, well: 0, seen: r.at, with: mine } : { key, kind: m.kind, reason: m.reason, count: 0, last: r.at, with: mine });
  }
  return [...out.values()];
}
