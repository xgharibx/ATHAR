/**
 * «متشابه ما تحفظ»: the places of the Quran that are most like each other and yet part, of those that a person holds
 * both of. Five at a time are recited before they are ever mixed up. One that was recited rightly, both ways in one
 * sitting, leaves the list for a good while; one that is mixed up joins the map. The list is made from the app's own text
 * (tools/scripts/hifz2/twins.mjs).
 */
import type { QuranSounds } from "../ear/quran";
import { measured, type SittingRecord } from "../record";
import { slipped } from "../tend/spots";
import { forkKey } from "./map";

export type Twin = [number, number];
/** So many at once. */
export const ROUND = 5;
/** For so many days one rests that was recited rightly. */
export const RESTS = 120;

export const readTwins = (text: string): Twin[] => text.trim().split("\n").map((l) => l.split(" ").map(Number) as Twin);

/** Both held, and not on the map already: the most alike first. */
export function twinsOf(q: QuranSounds, all: Twin[], held: Set<number>, known: Set<string>): Twin[] {
  return all.filter(([a, b]) => held.has(q.ayahOf(a)) && held.has(q.ayahOf(b)) && !known.has(forkKey(q, a, b)));
}

/** Those of which no sitting had both ways, without a slip in either ayah. */
export function untried(q: QuranSounds, list: Twin[], sittings: Array<Pick<SittingRecord, "way" | "stretches" | "marks">>): Twin[] {
  let left = list;
  for (const r of sittings) {
    if (!measured(r) || !r.stretches.length) continue;
    const slips = new Set(r.marks.filter(slipped).flatMap((m) => m.words.map((w) => q.ayahOf(w))));
    const right = (w: number) => r.stretches.some(([from, to]) => w >= from && w < to) && !slips.has(q.ayahOf(w));
    left = left.filter(([a, b]) => !right(a) || !right(b));
  }
  return left;
}

/** The next few, the most alike first. No ayah twice in a round. */
export function round(q: QuranSounds, list: Twin[]): Twin[] {
  const out: Twin[] = [];
  const met = new Set<number>();
  for (const twin of list) {
    if (out.length === ROUND) break;
    const ayahs = twin.map((w) => q.ayahOf(w));
    if (ayahs.some((y) => met.has(y) || met.has(y - 1) || met.has(y + 1))) continue;
    ayahs.forEach((y) => met.add(y));
    out.push(twin);
  }
  return out;
}
