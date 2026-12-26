/**
 * «مفترقاتك»: the places this person has mixed up, and no others. Every slip that came from another place of the same
 * words is kept with that place; here they become forks, two ayahs each. A fork is crossed when both of its ways have
 * been recited rightly since, and settled when that was so on two days (tend/spots.ts keeps the days).
 */
import type { ForkRow } from "../db";
import type { QuranSounds } from "../ear/quran";
import { placesAgain, type Mark } from "../record";
import { backIn, FIRM, wordOf, type Spot } from "../tend/spots";
import type { Roads } from "./roads";

type Span = [number, number];

export type Fork = {
  /** Its two ayahs, as the mushaf orders them: «2:58|7:161». */
  key: string;
  /** Where it was slipped last: that word in the first of the two, and in the second. */
  a: number;
  b: number;
  /** Every word of the two at which it was slipped. */
  at: [number[], number[]];
  /** In which of the two it was slipped last. */
  from: 0 | 1;
  /** How often, and when last (ms). */
  count: number;
  last: number;
  /** On how many days both ways were recited rightly since then: 0, 1, or 2, and then it is settled. */
  well: number;
  /** In how many days it comes back, 0 being today; null once it is settled. */
  back: number | null;
};

const ayahKey = (key: string): string => key.slice(0, key.lastIndexOf(":"));
/** The name of the fork between two words' ayahs. */
export const forkKey = (q: QuranSounds, a: number, b: number): string => [Math.min(a, b), Math.max(a, b)].map((w) => ayahKey(q.key(w))).join("|");

/** `held`: the ayahs that are held. A way through a place that is not held yet is not asked for. */
export function forksOf(q: QuranSounds, rows: ForkRow[], spots: Spot[], held: Set<number>, today: number, dayOf: (ms: number) => number): Fork[] {
  const by = new Map(spots.map((x) => [x.key, x]));
  const groups = new Map<string, ForkRow[]>();
  for (const r of rows) {
    const key = forkKey(q, wordOf(q, r.here), wordOf(q, r.there));
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: Fork[] = [];
  for (const [key, list] of groups) {
    const latest = list.reduce((x, r) => (r.last > x.last ? r : x));
    const [here, there] = [wordOf(q, latest.here), wordOf(q, latest.there)];
    const at: Fork["at"] = [[], []];
    const mine = new Set<Spot>();
    for (const r of list) {
      const [x, y] = [wordOf(q, r.here), wordOf(q, r.there)];
      const [a, b] = x < y ? [x, y] : [y, x];
      if (!at[0].includes(a)) at[0].push(a);
      if (!at[1].includes(b)) at[1].push(b);
      for (const [w, k] of [[x, r.here], [y, r.there]] as const) {
        const s = by.get(k);
        if (s && (w === x || !held.size || held.has(q.ayahOf(w)))) mine.add(s);
      }
    }
    const well = mine.size ? Math.min(...[...mine].map((s) => Math.min(FIRM, s.well ?? 0))) : 0;
    const backs = [...mine].flatMap((s) => backIn(s, today, dayOf) ?? []);
    out.push({
      key,
      a: Math.min(here, there),
      b: Math.max(here, there),
      at,
      from: here < there ? 0 : 1,
      count: list.reduce((n, r) => n + r.count, 0),
      last: latest.last,
      well,
      back: well >= FIRM ? null : backs.length ? Math.min(...backs) : 0,
    });
  }
  // What is to be crossed first, the most slipped before the others; then those that rest.
  return out.sort((x, y) => Number(x.well >= FIRM) - Number(y.well >= FIRM) || (x.back ?? 0) - (y.back ?? 0) || y.count - x.count || y.last - x.last);
}

/** What is recited of one side: the point with all that is alike around it in its ayah, and a little before and after. */
function around(q: QuranSounds, words: number[], alike: Span | null, mayStop: (w: number) => boolean): Span[] {
  const marks = words.map((w): Mark => {
    const ayah = q.ayahOf(w);
    // Not from the ayah's very first word, unless it is the point: that would ask for the step into the ayah too.
    const from = Math.min(w, Math.max(q.ayahAt[ayah]! + 1, alike?.[0] ?? w));
    const to = Math.max(w, Math.min(q.ayahAt[ayah + 1]!, alike?.[1] ?? w + 1) - 1);
    return { kind: "alert", words: from === to ? [w] : [from, to], reason: 1, sound: 0, heard: 0, at: 0 };
  });
  return placesAgain(q, marks, mayStop);
}

/**
 * Both ways of these forks to recite, one after the other: first the one that was slipped. What two of them share is
 * recited once. `roads`: the two places laid beside each other (roads.ts), when that is known.
 */
export function waysThrough(q: QuranSounds, forks: Array<Pick<Fork, "a" | "b" | "at" | "from">>, mayStop: (w: number) => boolean, roads: (a: number, b: number) => Roads | null = () => null): Span[] {
  const out: Span[] = [];
  for (const f of forks) {
    const both = roads(f.a, f.b)?.pieces.filter((p) => p.kind !== "part");
    const alike = (side: "a" | "b"): Span | null => (both?.length ? [both[0]![side][0], both[both.length - 1]![side][1]] : null);
    for (const side of [f.from, 1 - f.from] as const) {
      for (const span of around(q, f.at[side]!, alike(side ? "b" : "a"), mayStop)) {
        const met = out.find(([a, b]) => span[0] < b && span[1] > a);
        if (!met) out.push([...span]);
        else {
          const wide: Span = [Math.min(met[0], span[0]), Math.max(met[1], span[1])];
          // Grown together with one, it must not run into another.
          if (!out.some((o) => o !== met && wide[0] < o[1] && wide[1] > o[0])) [met[0], met[1]] = wide;
        }
      }
    }
  }
  return out;
}
