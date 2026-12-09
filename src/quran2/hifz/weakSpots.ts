/**
 * «مواضع تعثّرك»: the ayahs where your recitation from memory slipped, gathered
 * from every recitation kept (التسميع, and the memorisation session's), with
 * the words missed in each and how often.
 *
 * A slip stays until you recite that ayah again without one: the latest
 * recitation that covered it decides. So the list is what still needs work,
 * not a history.
 */
import { ayahIndex, pageOf, pageRange, refFromIndex, type Q2Meta } from "../data/meta";
import type { Q2TasmeeEntry } from "../store";

export type WeakSpot = {
  s: number;
  a: number;
  /** Word number → times missed since the ayah was last recited cleanly. */
  words: Map<number, number>;
  /** Words missed in all, over those recitations. */
  misses: number;
  /** The latest slip (ms). */
  last: number;
};

const KEY = /^(\d{1,3}):(\d{1,3}):(\d{1,3})$/;

/** The address of a recitation of the listed ayahs («s:a» each, in order). */
export function weakSessionTarget(spots: Array<{ s: number; a: number }>): string {
  return `/quran/tasmee/session?ayahs=${spots.map((x) => `${x.s}:${x.a}`).join(",")}&mode=hidden`;
}

/** «2:255,3:8» → the ayahs, those that exist only, without repeats. */
export function parseAyahList(value: string | null, meta: Q2Meta): Array<{ s: number; a: number }> {
  if (!value) return [];
  const seen = new Set<string>();
  const out: Array<{ s: number; a: number }> = [];
  for (const part of value.split(",")) {
    const m = /^(\d{1,3}):(\d{1,3})$/.exec(part.trim());
    if (!m) continue;
    const s = Number(m[1]);
    const a = Number(m[2]);
    if (s < 1 || s > 114 || a < 1 || a > meta.surahs[s - 1]!.ayahs || seen.has(`${s}:${a}`)) continue;
    seen.add(`${s}:${a}`);
    out.push({ s, a });
    if (out.length >= 60) break;
  }
  return out;
}

/** The ayahs a recitation covered («s:a»), read from its address; null if it cannot be told. */
export function coveredAyahs(target: string, meta: Q2Meta): string[] | null {
  const q = target.indexOf("?");
  if (q < 0) return null;
  const params = new URLSearchParams(target.slice(q + 1));
  const list = params.get("ayahs");
  if (list) return parseAyahList(list, meta).map((x) => `${x.s}:${x.a}`);
  const page = Number(params.get("page"));
  if (page >= 1 && page <= 604) {
    const [first, last] = pageRange(meta, page);
    const out: string[] = [];
    for (let i = first; i <= last; i++) out.push(refFromIndex(meta, i).join(":"));
    return out;
  }
  const s = Number(params.get("s"));
  if (!(s >= 1 && s <= 114)) return null;
  const count = meta.surahs[s - 1]!.ayahs;
  const from = Math.min(count, Math.max(1, Number(params.get("from")) || 1));
  const to = Math.min(count, Math.max(from, Number(params.get("to")) || from));
  const out: string[] = [];
  for (let a = from; a <= to; a++) out.push(`${s}:${a}`);
  return out;
}

/**
 * The weak spots still open, the ones slipped on most first (then the latest).
 *
 * `wordsIn` (the number of words of an ayah) lets a recitation stopped partway
 * count only what it reached: the ayahs at its end with every word missed were
 * never got to, so they are neither slips nor cleared.
 */
export function weakSpots(log: Q2TasmeeEntry[], meta: Q2Meta, wordsIn?: (s: number, a: number) => number): WeakSpot[] {
  const open = new Map<string, WeakSpot>();
  // Oldest first, so each recitation can clear what came before it.
  for (const entry of [...log].reverse()) {
    const slipped = new Map<string, number[]>();
    for (const key of [...entry.missed, ...(entry.slips ?? [])]) {
      const m = KEY.exec(key);
      if (!m) continue;
      const ayah = `${m[1]}:${m[2]}`;
      const list = slipped.get(ayah) ?? [];
      list.push(Number(m[3]));
      slipped.set(ayah, list);
    }
    const covered = coveredAyahs(entry.target, meta) ?? [];
    if (wordsIn) {
      const missedIn = new Map<string, Set<number>>();
      for (const key of entry.missed) {
        const m = KEY.exec(key);
        if (!m) continue;
        const ayah = `${m[1]}:${m[2]}`;
        missedIn.set(ayah, (missedIn.get(ayah) ?? new Set()).add(Number(m[3])));
      }
      while (covered.length) {
        const ayah = covered[covered.length - 1]!;
        const [s, a] = ayah.split(":").map(Number) as [number, number];
        const n = wordsIn(s, a);
        if (!n || (missedIn.get(ayah)?.size ?? 0) < n) break;
        covered.pop();
        slipped.delete(ayah);
      }
    }
    // A recitation that reached an ayah without a slip on it clears it.
    for (const ayah of covered) if (!slipped.has(ayah)) open.delete(ayah);
    for (const [ayah, words] of slipped) {
      const [s, a] = ayah.split(":").map(Number) as [number, number];
      if (s < 1 || s > 114 || a < 1 || a > meta.surahs[s - 1]!.ayahs) continue;
      const spot = open.get(ayah) ?? { s, a, words: new Map<number, number>(), misses: 0, last: 0 };
      // A word missed and also stumbled on in one recitation counts once.
      for (const w of new Set(words)) spot.words.set(w, (spot.words.get(w) ?? 0) + 1);
      spot.misses += new Set(words).size;
      spot.last = Math.max(spot.last, entry.at);
      open.set(ayah, spot);
    }
  }
  return [...open.values()].sort((x, y) => y.misses - x.misses || y.last - x.last || ayahIndex(meta, x.s, x.a) - ayahIndex(meta, y.s, y.a));
}

/** The pages memorised with a slip on them since they were last revised: they come back today. */
export function pagesToBringForward(missedKeys: string[], meta: Q2Meta, hifz: Record<number, { last: number }>, at: number): number[] {
  const pages = new Set<number>();
  for (const key of missedKeys) {
    const m = KEY.exec(key);
    if (!m) continue;
    const s = Number(m[1]);
    const a = Number(m[2]);
    if (s < 1 || s > 114 || a < 1 || a > meta.surahs[s - 1]!.ayahs) continue;
    const page = pageOf(meta, s, a);
    const card = hifz[page];
    if (card && card.last < at) pages.add(page);
  }
  return [...pages].sort((x, y) => x - y);
}
