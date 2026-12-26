/**
 * «ما تصلي به»: today's review shared out over the prayers in which a person chooses what to
 * recite. Only from what comes today anyway: the near and the cycle; and only what is firm.
 * A place that slipped is for reciting to a listener, and a new lesson too.
 *
 * Each prayer gets one stretch, in the mushaf's order, that ends with a surah or a rukuʿ. The witr and the sunnah of Fajr keep
 * the surahs that are narrated for them.
 */
import type { QuranSounds } from "../ear/quran";
import { ayahsOf } from "../words";
import { listed, PAGE, spans, type Shape, type Span, type Wird } from "../tend/wird";
import { minutesOf, type Times } from "./times";

export type Prayer = "fajr" | "duha" | "dhuhr" | "maghrib" | "isha" | "qiyam" | "witr";
/** In the order of the day, which begins at Fajr. */
export const PRAYERS: Prayer[] = ["fajr", "duha", "dhuhr", "maghrib", "isha", "qiyam", "witr"];

export type Length = "light" | "usual" | "long";
export type Praying = { prayers: Prayer[]; length: Length };
export const FIRST_PRAYING: Praying = { prayers: ["duha", "isha", "qiyam", "witr"], length: "usual" };

export type Portion = {
  prayer: Prayer;
  spans: Span[];
  from: "near" | "cycle" | "sunnah";
};

/** Pages for each, at its usual length. */
const PAGES: Record<Exclude<Prayer, "fajr" | "witr">, number> = { duha: 1, dhuhr: 0.5, maghrib: 0.5, isha: 0.5, qiyam: 4 };
const LENGTHS: Record<Length, number> = { light: 0.5, usual: 1, long: 2 };
/** The short ones begin with what is near, since it is short too and is to be said every day. */
const NEAR_FIRST = new Set<Prayer>(["dhuhr", "maghrib", "isha"]);
/** «سبح» and al-Kafirun and al-Ikhlas in the witr (an-Nasa'i); al-Kafirun and al-Ikhlas before Fajr (Muslim). */
const NARRATED: Partial<Record<Prayer, number[]>> = { fajr: [109, 112], witr: [87, 109, 112] };
/** A stretch shorter than this (words) is not given to a prayer; and one that has less than this part of what the prayer asks for only when there is nothing better. */
const LEAST = 10;
const ENOUGH = 0.4;

/** The minute of the day at which a prayer's time begins, and at which it ends; the night's go on past midnight, to Fajr. */
export function windowOf(p: Prayer, t: Times): [number, number] {
  const m = (k: keyof Times) => minutesOf(t[k]);
  const fajr = m("Fajr") + 1440;
  // Past midnight for the late Isha of a northern summer.
  const isha = m("Isha") < m("Maghrib") ? m("Isha") + 1440 : m("Isha");
  switch (p) {
    case "fajr": return [m("Fajr"), m("Sunrise")];
    case "duha": return [m("Sunrise") + 16, m("Dhuhr") - 10];
    case "dhuhr": return [m("Dhuhr"), m("Asr")];
    case "maghrib": return [m("Maghrib"), isha];
    default: return [isha, fajr];
  }
}

/** The minute of the wird's day at a moment: past midnight it goes on counting until Fajr. */
export function minuteOf(ms: number, t: Times): number {
  const d = new Date(ms);
  const m = d.getHours() * 60 + d.getMinutes();
  return m < minutesOf(t.Fajr) ? m + 1440 : m;
}

/**
 * What to pray with. `firm` tells which ayahs are firm enough; `minute` is now, in the wird's
 * day: a prayer whose time has gone gets nothing.
 */
export function share(g: { q: QuranSounds; shape: Shape; wird: Pick<Wird, "near" | "cycle">; held: (id: number) => boolean; firm: (id: number) => boolean; praying: Praying; times: Times; minute: number }): Portion[] {
  const { shape, praying } = g;
  const pools = { near: listed(g.wird.near).filter(g.firm), cycle: listed(g.wird.cycle).filter(g.firm) };
  const out: Portion[] = [];
  for (const prayer of PRAYERS) {
    if (!praying.prayers.includes(prayer) || windowOf(prayer, g.times)[1] <= g.minute) continue;
    const surahs = NARRATED[prayer];
    if (surahs) {
      const whole = surahs.map((s) => ayahsOf(g.q, s));
      if (whole.every((s) => listed([s]).every(g.held))) out.push({ prayer, spans: whole, from: "sunnah" });
      continue;
    }
    const words = PAGES[prayer as keyof typeof PAGES] * PAGE * LENGTHS[praying.length];
    const order = NEAR_FIRST.has(prayer) ? (["near", "cycle"] as const) : (["cycle", "near"] as const);
    for (const from of order) {
      const ids = take(shape, pools[from], words, prayer === "qiyam");
      if (!ids.length) continue;
      const taken = new Set(ids);
      pools[from] = pools[from].filter((id) => !taken.has(id));
      out.push({ prayer, spans: spans(ids), from });
      break;
    }
  }
  return out;
}

/** How good a place it is to bow at: where a surah ends, or a rukuʿ; a page's end is only a little better than anywhere. */
const bow = (shape: Shape, id: number): number => (shape.end(id) === 3 ? 3 : shape.ruku(id) ? 2.4 : shape.end(id) ? 0.4 : 0);

/**
 * A stretch of about so many words, from the first place in the pool that has enough for this
 * prayer, to the best place to bow at. The night prayer may go on to the stretches after it, but
 * only forward: in a prayer one keeps to the mushaf's order.
 */
function take(shape: Shape, pool: number[], words: number, more: boolean): number[] {
  const size = (ids: number[]) => ids.reduce((n, id) => n + shape.words(id), 0);
  // The pool has gaps, where something slipped: what stands between two of them may be only an ayah.
  const runs = spans(pool).map((s) => listed([s]));
  const enough = runs.findIndex((r) => size(r) >= words * ENOUGH);
  const first = enough >= 0 ? enough : runs.reduce((best, r, i) => (size(r) > size(runs[best]!) ? i : best), 0);
  const out: number[] = [];
  let had = 0;
  for (let i = first; i < runs.length && had < words * 0.6; i++) {
    const run = runs[i]!;
    if (out.length && (!more || run[0]! < out[out.length - 1]!)) break;
    if (size(run) < LEAST) continue;
    const want = words - had;
    let best = 0;
    let bestScore = -Infinity;
    let mine = 0;
    for (let k = 0; k < run.length; k++) {
      mine += shape.words(run[k]!);
      if (best && mine > want * 1.9) break;
      const score = bow(shape, run[k]!) - 2.2 * Math.abs(Math.log(mine / want));
      if (score > bestScore) {
        best = k + 1;
        bestScore = score;
      }
    }
    out.push(...run.slice(0, best));
    had += size(run.slice(0, best));
  }
  return out;
}

/** A prayer of two rakʿahs: its part in two, as near to halves as a good place to bow at allows. None for a single ayah. */
export function halves(shape: Shape, list: Span[]): [Span[], Span[]] | null {
  const ids = listed(list);
  const all = ids.reduce((n, id) => n + shape.words(id), 0);
  let best = 0;
  let bestScore = -Infinity;
  let size = 0;
  for (let i = 0; i < ids.length - 1; i++) {
    size += shape.words(ids[i]!);
    const score = bow(shape, ids[i]!) - 2.2 * Math.abs(Math.log(size / (all - size)));
    if (score > bestScore) {
      best = i + 1;
      bestScore = score;
    }
  }
  return best ? [spans(ids.slice(0, best)), spans(ids.slice(best))] : null;
}
