/**
 * What a sitting leaves behind in the memory of what is held: every recitation counts by
 * itself, whether the plan asked for it or not. And how it is taken back.
 */
import type { QuranSounds } from "../ear/quran";
import { measured, type SittingRecord } from "../record";
import { after, hear, judged, type Held } from "./held";
import { spotsAfter, wordOf, type Spot } from "./spots";

/** What was there before a sitting changed it, kept with its record for some days. */
export type Before = { held: Held[]; spots: Spot[]; learned: number[]; made: string[] };

/** What was missed of last night and may still be recited as if in it: these ayahs, and the moment of the night they count for. */
export type Missed = { ids: Set<number>; at: number };

export type Taught = { held: Held[]; spots: Spot[]; before: Before };

/**
 * `held` and `spots` are what was known; `lesson` are the ayahs of today's lesson: said
 * from memory without a word given, they are learned.
 */
export function teach(q: QuranSounds, r: SittingRecord, held: Map<number, Held>, spots: Map<string, Spot>, lesson: [number, number] | null, dayOf: (ms: number) => number, missed: Missed | null = null): Taught {
  const changedSpots = spotsAfter(q, r, spots, dayOf);
  const well = new Set(changedSpots.filter((x) => x.seen === r.at && x.well).map((x) => q.ayahOf(wordOf(q, x.key))));
  const out: Held[] = [];
  const learned: number[] = [];
  for (const x of hear(q, r)) {
    const h = held.get(x.id);
    if (h) {
      const next = after(h, x, r.at, well.has(x.id), missed?.ids.has(x.id) ? missed.at : r.at);
      if (next.read !== h.read || next.own !== h.own || next.join !== h.join) out.push(next);
    } else if (lesson && measured(r) && x.id >= lesson[0] && x.id < lesson[1] && x.whole && x.grade !== 1) {
      learned.push(x.id);
      out.push({ id: x.id, since: r.at, learned: r.at, from: "lesson", read: r.at, own: judged(undefined, x.grade || 3, r.at, false), ...(x.join ? { join: judged(undefined, x.join, r.at, false) } : {}) });
    }
  }
  return {
    held: out,
    spots: changedSpots,
    before: {
      held: out.flatMap((h) => held.get(h.id) ?? []),
      learned,
      spots: changedSpots.flatMap((x) => spots.get(x.key) ?? []),
      made: changedSpots.filter((x) => !spots.has(x.key)).map((x) => x.key),
    },
  };
}

/**
 * Back to what was before a sitting, wherever nothing has changed it since. What a later
 * sitting has touched stays as it is.
 */
export function undo(r: SittingRecord, held: Map<number, Held>, spots: Map<string, Spot>): { held: Held[]; gone: number[]; spots: Spot[]; lost: string[] } {
  const b = r.before;
  const out = { held: [] as Held[], gone: [] as number[], spots: [] as Spot[], lost: [] as string[] };
  if (!b) return out;
  const latest = (h: Held | undefined) => h !== undefined && Math.max(h.read, h.own?.last ?? 0, h.join?.last ?? 0) <= r.at;
  for (const h of b.held) if (latest(held.get(h.id))) out.held.push(h);
  for (const id of b.learned) if (latest(held.get(id))) out.gone.push(id);
  const mine = (x: Spot | undefined) => x !== undefined && Math.max(x.last, x.seen ?? 0) <= r.at;
  for (const x of b.spots) if (mine(spots.get(x.key))) out.spots.push(x);
  for (const key of b.made) if (mine(spots.get(key))) out.lost.push(key);
  return out;
}
